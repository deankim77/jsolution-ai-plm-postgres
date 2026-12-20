// Run from jsolution-ai-plm-postgres with Node 24. Preview unless --apply.
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
const edges={13:[14,15,16,17,18],14:[19,20,21,22,23],15:[24,25,26],16:[27,28,29],17:[29,30,31],18:[32,33,34,35,36]}
const pn=n=>'P-'+String(n).padStart(6,'0')
export async function link(db,apply){
  await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE')
  try{
    const {rows:projects}=await db.query(`SELECT p.id,p.name,u.id AS actor FROM projects p
      JOIN project_members m ON m.project_id=p.id AND m.project_role='PM'
      JOIN users u ON u.id=m.user_id AND u.company_id=p.company_id
      WHERE p.company_id='company-jsolution' AND p.code='DUOTITE-HIFU-DEMO'
      AND p.name='DUOTITE 차세대 HIFU 의료기기 개발' AND lower(u.email)='dean@jsolution.io' AND u.status='active'`)
    if(projects.length!==1)throw Error('프로젝트 또는 PM 확인 필요')
    const p=projects[0]
    const {rows}=await db.query(`SELECT b.id,b.note,a.part_number AS src,c.part_number AS dst,
      a.name AS parent,c.name AS child,b.quantity FROM product_bom_items b
      JOIN product_parts a ON a.id=b.parent_part_id AND a.company_id=b.company_id
      JOIN product_parts c ON c.id=b.child_part_id AND c.company_id=b.company_id
      WHERE b.company_id='company-jsolution' AND a.part_number=ANY($1::text[]) FOR UPDATE OF b`,[Object.keys(edges).map(pn)])
    const wanted=new Set(Object.entries(edges).flatMap(([a,children])=>children.map(c=>pn(a)+'/'+pn(c))))
    const ids=[]
    for(const r of rows){
      if(!wanted.delete(r.src+'/'+r.dst)||!(r.src===pn(13)?r.parent==='DUOTITE':r.parent.startsWith('DUOTITE '))||!r.child.startsWith('DUOTITE ')||
        Number(r.quantity)!==(r.dst===pn(22)?2:r.dst===pn(23)?4:1))throw Error('BOM 구성 불일치')
      if(!r.note?.trim())ids.push(r.id)
      else if(!r.note.includes(p.name))throw Error('기존 메모 확인 필요')
    }
    if(wanted.size)throw Error('누락된 BOM 연결 '+[...wanted].join(','))
    if(apply&&ids.length){
      const now=Math.floor(Date.now()/1000)
      const result=await db.query(`UPDATE product_bom_items SET note=$1,updated_at=$2
        WHERE company_id='company-jsolution' AND id=ANY($3::text[]) RETURNING id`,[p.name+' | 시연용 가상 BOM',now,ids])
      if(result.rows.length!==ids.length)throw Error('연결 건수 불일치')
      await db.query(`INSERT INTO audit_logs (id,company_id,actor_user_id,action,entity_type,entity_id,detail,created_at)
        VALUES ($1,'company-jsolution',$2,'DEMO_BOM_LINKED','PROJECT',$3,$4,$5)`,[randomUUID(),p.actor,p.id,JSON.stringify({root:pn(13),ids}),now])
    }
    await db.query(apply?'COMMIT':'ROLLBACK')
    return {project:p.name,root:pn(13),links:rows.length,changed:ids.length,unchanged:rows.length-ids.length}
  }catch(e){await db.query('ROLLBACK');throw e}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  if(args.length>1||args.length&&args[0]!=='--apply')throw Error('사용법: node link-duotite-bom.mjs [--apply]')
  if(!process.env.DATABASE_URL)process.loadEnvFile('.env')
  if(!process.env.DATABASE_URL)throw Error('DATABASE_URL 필요')
  const pg=createRequire(resolve('package.json'))('pg')
  const db=new pg.Client({connectionString:process.env.DATABASE_URL})
  await db.connect()
  try{console.log(args.length?'적용 완료':'미리보기',await link(db,!!args.length))}finally{await db.end()}
}
