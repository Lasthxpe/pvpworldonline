import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),destination=path.join(root,'legal-drafts/coinremitter-release');
await fs.mkdir(path.dirname(destination),{recursive:true});
await fs.mkdir(destination,{recursive:false});
const changes={
 'payments-and-refunds.html':[
  ['Криптоплатежи обрабатываются через NOWPayments.','Новые криптоплатежи обрабатываются через Coinremitter. Ранее выданные счета NOWPayments проверяются через прежнего провайдера.'],
  ['Например, USDT в сети TRON TRC20 и USDT в другой сети нельзя считать взаимозаменяемыми адресатами одного платежа.','На первом этапе доступен LTC в сети Litecoin Mainnet. Другие валюты доступны только после их появления в форме оплаты. Комиссию твоего кошелька за отправку оплачиваешь ты; комиссии обработки и пересылки со стороны игры не уменьшают купленные алмазы.'],
  ['Его условия и ограничения доступны на https://nowpayments.io/doc/fd-tos.pdf?v=1.0.','Условия Coinremitter: https://coinremitter.com/terms-services. Для ранее выданных счетов NOWPayments: https://nowpayments.io/doc/fd-tos.pdf?v=1.0.'],
  ['а не обещание отменить счёт у NOWPayments или отменить перевод в блокчейне.','а не обещание отменить счёт платёжного провайдера или перевод в блокчейне.']],
 'privacy-policy.html':[
  ['и NOWPayments при выбранном платеже.','и Coinremitter при новом криптоплатеже либо NOWPayments при проверке ранее выданного им счёта.'],
  ['При переходе к криптооплате NOWPayments обрабатывает данные платежа, соединения и при необходимости проверки личности по своим документам: https://nowpayments.io/privacy-policy и https://nowpayments.io/doc/fd-tos.pdf?v=1.0.',
   'При новом криптоплатеже Coinremitter обрабатывает данные платежа и соединения по своим документам: https://coinremitter.com/privacy-policy и https://coinremitter.com/terms-services. При проверке ранее выданных счетов NOWPayments применяются его документы: https://nowpayments.io/privacy-policy и https://nowpayments.io/doc/fd-tos.pdf?v=1.0.']],
 'cookies-and-storage.html':[
  ['При переходе к Google или NOWPayments открываются их страницы,','При переходе к Google, Coinremitter или к ранее выданному счёту NOWPayments открываются их страницы,']]
};
const originals=[];
for(const [file,replacements]of Object.entries(changes)){
 const original=await fs.readFile(path.join(root,'legal',file));let text=original.toString('utf8');
 for(const [before,after]of replacements){if(text.split(before).length!==2)throw Error('Legal draft anchor mismatch: '+file);text=text.replace(before,after);}
 text=text.replace('Версия 1.0 · Действует с 17 ноября 2026 года','Проект версии 1.1 · Не опубликовано');
 await fs.writeFile(path.join(destination,file),text);
 originals.push({path:'legal/'+file,sha256:createHash('sha256').update(original).digest('hex')});
}
await fs.writeFile(path.join(destination,'REVIEW.md'),'# Provider disclosure draft — NOT PUBLISHED\n\nDraft 1.1 for LTC-first Coinremitter checkout with retained legacy NOWPayments obligations. Owner review required. No governing-law, age, refund entitlement or retention rules changed. The current published pages, PUBLISHED marker and legal/release.json remain untouched. Before publishing, archive the accepted 1.0 set, choose the actual effective date, recompute the full document-set hash and test new acceptance through the existing legal workflow. Do not copy draft pages over accepted 1.0 without a new release. Official sources: https://coinremitter.com/terms-services and https://coinremitter.com/privacy-policy.\n');
await fs.writeFile(path.join(destination,'source-hashes.json'),JSON.stringify({publishedFilesUnchanged:true,originals},null,2));
console.log(JSON.stringify({draft:destination,documents:3,publishedLegalChanged:false}));
