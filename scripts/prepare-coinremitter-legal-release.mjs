import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export const documentHash=pages=>createHash('sha256').update(pages.map(([name,text])=>name+'\0'+text.replaceAll('\r\n','\n')).join('\0')).digest('hex');
export function legalReleaseFiles(pages,release,date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw Error('explicit effective date required');
 if(release.version!=='1.0'||release.documents.length!==6)throw Error('reviewed base required');
 const heading='Версия 1.1 · Действует с '+new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jerusalem'}).format(new Date(date+'T12:00:00Z')).replace(/\s*г\.$/,' года');
 const files={};
 for(const [name,text]of Object.entries(pages)){
  const before=text.includes('Проект версии 1.1 · Не опубликовано')?'Проект версии 1.1 · Не опубликовано':'Версия 1.0 · Действует с 17 ноября 2026 года';
  if(text.split(before).length!==2)throw Error('legal heading mismatch');
  files[name]=text.replace(before,heading).replaceAll('\r\n','\n');
 }
 const documents=release.documents.map(doc=>{const name=doc.slug+'.html';if(!files[name])throw Error('missing document');return [name,files[name]];});
 const next={...release,version:'1.1',effectiveDate:date,hash:documentHash(documents)};
 files['release.json']=JSON.stringify(next,null,2)+'\n';
 return {files,release:next};
}

export async function prepareLegalRelease(root,date){
 const legal=path.join(root,'legal'),old=JSON.parse(await fs.readFile(path.join(legal,'release.json'),'utf8'));
 const draft=path.join(root,'legal-drafts/coinremitter-release'),source=JSON.parse(await fs.readFile(path.join(draft,'source-hashes.json'),'utf8'));
 const pages={};
 for(const name of [...old.documents.map(doc=>doc.slug+'.html'),'index.html']){
  const original=await fs.readFile(path.join(legal,name));
  // Index is navigation/preferences, not one of the six accepted documents.
  // Preserve its current links and controls; never substitute the older index.
  if(name!=='index.html'&&!original.equals(await fs.readFile(path.join(legal,'versions/1.0',name))))throw Error('accepted archive mismatch');
  const approved=source.originals.find(item=>item.path==='legal/'+name);
  if(approved&&createHash('sha256').update(original).digest('hex')!==approved.sha256)throw Error('draft source changed');
  pages[name]=approved?await fs.readFile(path.join(draft,name),'utf8'):original.toString('utf8');
 }
 const archiveRelease=await fs.readFile(path.join(legal,'versions/1.0/release.json'));
 if(!archiveRelease.equals(await fs.readFile(path.join(legal,'release.json'))))throw Error('release archive mismatch');
 const result=legalReleaseFiles(pages,old,date),destination=path.join(root,'reports','coinremitter-legal-release-'+randomUUID());
 await fs.mkdir(destination,{recursive:false});await fs.mkdir(path.join(destination,'legal/versions/1.1'),{recursive:true});
 for(const [name,text]of Object.entries(result.files)){
  await fs.writeFile(path.join(destination,'legal',name),text,{flag:'wx'});
  await fs.writeFile(path.join(destination,'legal/versions/1.1',name),text,{flag:'wx'});
 }
 await fs.writeFile(path.join(destination,'RELEASE-REVIEW.md'),'# Version 1.1 — prepared, not published\n\nOnly provider/payment disclosures change. Accepted version 1.0 remains untouched in the source checkout and production. Proposed effective date: '+date+'. Hash: '+result.release.hash+'. Hash basis: ordered six document filenames and LF-normalized complete HTML, separated by NUL. Index and release metadata excluded from that hash.\n\nThe existing legal gate requires explicit acceptance of this new hash for every ordinary account before protected actions; it does not manufacture consent, erase old history or migrate acceptances. Review this login/gameplay effect before publication. Existing terms require 30 days notice for material non-urgent changes; this package does not assert an exemption or establish that notice has occurred. Confirm applicable notice/effective date before applying it to a release. If the date changes, regenerate a new artifact. Do not silently overwrite PUBLISHED or accepted version 1.0.\n');
 return {destination,version:result.release.version,effectiveDate:date,hash:result.release.hash,documents:6,acceptedArchiveUnchanged:true,published:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 console.log(JSON.stringify(await prepareLegalRelease(path.resolve(import.meta.dirname,'..'),process.argv[2])));
}
