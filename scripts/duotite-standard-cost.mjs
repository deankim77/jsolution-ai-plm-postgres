// Run from the AI PMS repo. One-time demo standard pricing, preview by default.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const company = 'company-jsolution'
const projectCode = 'DUOTITE-HIFU-DEMO'
const part = n => 'P-' + String(n).padStart(6, '0')
const assemblies = {13:[14,15,16,17,18],14:[19,20,21,22,23],15:[24,25,26],16:[27,28,29],17:[29,30,31],18:[32,33,34,35,36]}
const targets = [210000,135000,320000,24000,12000,220000,385000,780000,62000,245000,85000,48000,65000,420000,175000,180000,185000,215000]
const numbers = Array.from({length:24},(_,i)=>part(i+13))

export async function run(db, apply=false) {
  const read = async (sql,args) => (await db.query(sql,args)).rows
  await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE')
  try {
    const projects = await read(`SELECT p.id,p.name,m.user_id FROM projects p
      JOIN project_members m ON m.project_id=p.id AND m.project_role='PM'
      JOIN users u ON u.id=m.user_id AND u.company_id=p.company_id
      WHERE p.company_id=$1 AND p.code=$2 AND lower(u.email)='dean@jsolution.io' AND u.status='active'`,[company,projectCode])
    assert.equal(projects.length,1,'Check demo project and PM')
    const project=projects[0]
    const parts=await read(`SELECT p.id,p.part_number,p.name,p.standard_cost,c.target_cost
      FROM product_parts p LEFT JOIN project_part_costs c ON c.company_id=p.company_id AND c.part_id=p.id AND c.project_id=$2
      WHERE p.company_id=$1 AND p.part_number=ANY($3::text[]) AND p.status='active' AND p.spec LIKE '[시연] %'
      ORDER BY p.part_number FOR UPDATE OF p`,[company,project.id,numbers])
    assert.deepEqual(parts.map(p=>p.part_number),numbers,'Unexpected part list')
    assert.equal(parts[0].name,'DUOTITE')
    assert(parts.slice(1).every(p=>p.name.startsWith('DUOTITE ')))
    const ids=parts.map(p=>p.id)
    const links=await read(`SELECT parent_part_id,child_part_id,quantity,note FROM product_bom_items
      WHERE company_id=$1 AND (parent_part_id=ANY($2::text[]) OR child_part_id=ANY($2::text[]))`,[company,ids])
    const expected=Object.entries(assemblies).flatMap(([a,list])=>list.map(i=>[+a,i,i===22?2:i===23?4:1].join('/')))
    assert.deepEqual(links.map(l=>[ids.indexOf(l.parent_part_id)+13,ids.indexOf(l.child_part_id)+13,+l.quantity].join('/')).sort(),expected.sort(),'Unexpected or shared BOM')
    assert(links.every(l=>l.note?.includes(project.name)),'Check project link')
    const other=await read('SELECT part_id FROM project_part_costs WHERE company_id=$1 AND project_id<>$2 AND part_id=ANY($3::text[])',[company,project.id,ids])
    assert.equal(other.length,0,'Shared project costs detected')
    const roots=await read('SELECT project_id,root_part_id FROM project_cost_bom_roots WHERE company_id=$1 AND root_part_id=ANY($2::text[])',[company,ids])
    assert.deepEqual(roots,[{project_id:project.id,root_part_id:ids[0]}],'Check DUOTITE project root assignment')
    const changes=[]
    for(const [i,p] of parts.slice(6).entries()){
      assert.equal(+p.target_cost,targets[i],p.part_number+' target changed')
      if(+p.standard_cost===targets[i])continue
      assert.equal(+p.standard_cost,0,p.part_number+' existing standard price')
      changes.push({id:p.id,code:p.part_number,previous:p.standard_cost,price:targets[i]})
    }
    const now=Math.floor(Date.now()/1000)
    if(apply && changes.length){
      for(const c of changes){
        const updated=await read('UPDATE product_parts SET standard_cost=$1,updated_at=$2 WHERE company_id=$3 AND id=$4 AND COALESCE(standard_cost,0)=0 RETURNING standard_cost',[c.price,now,company,c.id])
        assert.equal(+updated[0]?.standard_cost,c.price)
      }
      await db.query(`INSERT INTO audit_logs(id,company_id,actor_user_id,action,entity_type,entity_id,detail,created_at)
        VALUES($1,$2,$3,'DEMO_STANDARD_COST','PROJECT',$4,$5,$6)`,[randomUUID(),company,project.user_id,project.id,JSON.stringify({changes}),now])
    }
    const totals=await read(`WITH RECURSIVE tree(id,qty) AS (
      SELECT id,1::numeric FROM product_parts WHERE company_id=$1 AND id=$2
      UNION ALL SELECT b.child_part_id,t.qty*b.quantity::numeric FROM tree t
      JOIN product_bom_items b ON b.parent_part_id=t.id AND b.company_id=$1)
      SELECT sum(t.qty*p.standard_cost) AS total FROM tree t JOIN product_parts p ON p.id=t.id AND p.company_id=$1
      WHERE p.id=ANY($3::text[])`,[company,ids[0],ids.slice(6)])
    if(apply)assert.equal(+totals[0].total,3911000)
    await db.query(apply?'COMMIT':'ROLLBACK')
    return {projectCode,apply,changes:changes.length,standardRollup:Number(totals[0].total),expected:3911000}
  } catch(e){await db.query('ROLLBACK');throw e}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  if(args.length>1||args.length&&args[0]!=='--apply')throw Error('Expected [--apply]')
  if(!process.env.DATABASE_URL)process.loadEnvFile('.env')
  if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required')
  const pg=createRequire(resolve('package.json'))('pg')
  const db=new pg.Client({connectionString:process.env.DATABASE_URL})
  await db.connect()
  try{console.log(await run(db,args.length===1))}finally{await db.end()}
}
