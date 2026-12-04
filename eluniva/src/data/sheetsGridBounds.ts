export const SHEETS_GRID_FIELDS='spreadsheetId,sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))';
export type BoundedSheetRange=Readonly<{tab:string;rows:number;endColumn:string;columns:number;a1:string}>;
export function boundedSheetRanges(payload:unknown,id:string,required:readonly string[],invalid:()=>Error):BoundedSheetRange[]{
 const r=payload as {spreadsheetId?:unknown;sheets?:unknown}|null;
 if(!r||r.spreadsheetId!==id||!Array.isArray(r.sheets)||r.sheets.length>128)throw invalid();
 const ids=new Set<number>();
 const sheets=r.sheets as Array<{properties?:{title?:unknown;sheetId?:unknown;sheetType?:unknown;gridProperties?:{rowCount?:unknown;columnCount?:unknown}}}|null>;
 return required.map(range=>{
  const match=/^([A-Za-z_]+)!A1:([A-Z])([1-9]\d*)$/.exec(range);
  if(!match)throw invalid();
  const [,tab,endColumn,endRow]=match;
  const found=sheets.filter(value=>value?.properties?.title===tab);
  if(found.length!==1)throw invalid();
  const p=found[0]?.properties,g=p?.gridProperties;
  const columns=endColumn.charCodeAt(0)-64;
  if(p?.sheetType!=='GRID'||typeof p.sheetId!=='number'||!Number.isSafeInteger(p.sheetId)||p.sheetId<0||ids.has(p.sheetId)||
     typeof g?.rowCount!=='number'||!Number.isSafeInteger(g.rowCount)||g.rowCount<1||
     typeof g.columnCount!=='number'||!Number.isSafeInteger(g.columnCount)||g.columnCount<columns)throw invalid();
  ids.add(p.sheetId);
  const rows=Math.min(Number(endRow),g.rowCount);
  return {tab,rows,endColumn,columns,a1:"'"+tab+"'!A1:"+endColumn+rows};
 });
}
export function matchesSheetRange(raw:unknown,range:BoundedSheetRange):boolean{
 if(typeof raw!=='string')return false;
 const m=/^(?:'([A-Za-z_]+)'|([A-Za-z_]+))!\$?A\$?1:\$?([A-Z])\$?([1-9]\d*)$/.exec(raw);
 return !!m&&(m[1]??m[2])===range.tab&&m[3]===range.endColumn&&m[4]===String(range.rows);
}
