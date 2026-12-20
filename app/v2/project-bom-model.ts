export type BomRow = {
  id:string; parentPartId:string; childPartId:string; quantity:number;
  unit:string; sortOrder:number; note?:string;
};
export type Part = {
  id:string; partNumber:string; name:string; partType:string; unit:string;
  status:string; rollupCost?:number;
};
export type Expansion = {
  mode:"roots"|"all"|"none";
  overrides:ReadonlyMap<string,boolean>;
};
export const initialExpansion:Expansion = {mode:"roots",overrides:new Map()};

type TreeRow = {
  path:string; depth:number; part:Part; quantity:number; unit:string;
  hasChildren:boolean; expanded:boolean;
};

export function indexBom(parts:Part[], links:BomRow[]){
  const byId = new Map(parts.map(part=>[part.id,part]));
  const children = new Map<string,BomRow[]>();
  const childIds = new Set<string>();
  for(const link of links){
    if(!byId.has(link.parentPartId) || !byId.has(link.childPartId))continue;
    const list = children.get(link.parentPartId) ?? [];
    list.push(link);
    children.set(link.parentPartId,list);
    childIds.add(link.childPartId);
  }
  for(const list of children.values())list.sort((a,b)=>a.sortOrder-b.sortOrder);
  const roots = [...children.keys()].filter(id=>!childIds.has(id));
  return {byId,children,roots};
}

export function visibleBomRows(tree:ReturnType<typeof indexBom>, expansion:Expansion){
  const rows:TreeRow[] = [];
  // An assembly can occur in several branches. Only a repeat on the current path is a cycle.
  const ancestors = new Set<string>();
  function visit(id:string,path:string,link?:BomRow){
    const part = tree.byId.get(id);
    if(!part || ancestors.has(id))return;
    const depth = ancestors.size;
    const children = tree.children.get(id) ?? [];
    const hasChildren = children.length>0;
    const defaultOpen = expansion.mode==="all" || (expansion.mode==="roots" && depth===0);
    const expanded = hasChildren && (expansion.overrides.get(path) ?? defaultOpen);
    rows.push({path,depth,part,quantity:Number(link?.quantity??1),unit:link?.unit||part.unit,hasChildren,expanded});
    if(!expanded)return;
    ancestors.add(id);
    for(const child of children)visit(child.childPartId,path+"/"+encodeURIComponent(child.id),child);
    ancestors.delete(id);
  }
  for(const root of tree.roots)visit(root,encodeURIComponent(root));
  return rows;
}
