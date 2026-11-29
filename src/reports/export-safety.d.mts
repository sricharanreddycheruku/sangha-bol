export interface ExportSnapshot {group:object;log:object;meeting:string|null}
export function sameExportSnapshot(a:ExportSnapshot|null,b:ExportSnapshot|null):boolean;
export function exactWaText(text:string,max?:number):string|null;
