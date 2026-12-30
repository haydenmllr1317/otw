import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { publicAddress, articleUrl, articleHtml, extractArticle } from '../src/lib/article-metadata.ts';
const page = (html, headers={}) => ({status:200,headers:{'content-type':'text/html',...headers},body:Readable.from([html])});
const resolve = async () => [{address:'93.184.216.34',family:4}];
test('article metadata reads Open Graph, entities, multiple citation authors and JSON-LD',()=>{
 assert.deepEqual(extractArticle('<meta property="og:title" content="A &amp; B"><meta name="citation_author" content="Alice"><meta name="citation_author" content="Bob">','https://example.com/'),{title:'A & B',authors:'Alice, Bob',url:'https://example.com/'});
 const ld='<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","headline":"News","author":[{"@type":"Person","name":"Alice"},{"name":"Bob"}]}]}</script>';
 assert.equal(extractArticle(ld,'https://example.com/').authors,'Alice, Bob');
 assert.equal(extractArticle('<title>Fallback</title><script type="application/ld+json">broken</script>','https://example.com/').title,'Fallback');
 assert.equal(extractArticle('<meta property="og:title" content="No author">','https://example.com/').authors,'');
 assert.throws(()=>extractArticle('<html></html>','https://example.com/'));
});
test('URL and IP checks block credentials, local networks, metadata services, mapped and special addresses',()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.0.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','::1','::','fc00::1','fe80::1','::ffff:127.0.0.1','64:ff9b::7f00:1'])assert.equal(publicAddress(ip),false,ip);
 assert(publicAddress('93.184.216.34'));
 for(const url of ['file:///etc/passwd','https://user:pass@example.com','http://localhost','https://example.com:3000','http://foo.local'])assert.throws(()=>articleUrl(url));
});
test('all DNS answers and every redirect are checked, with the verified address passed to transport',async()=>{
 let sent=0;
 await assert.rejects(()=>articleHtml('https://example.com/',{resolve:async()=>[{address:'127.0.0.1',family:4}],request:async()=>{sent++;return page('no')}}));
 assert.equal(sent,0);
 const targets=[];
 const result=await articleHtml('https://example.com/',{resolve,request:async(url,address)=>{targets.push(url.href);assert.equal(address.address,'93.184.216.34');return targets.length===1?{status:302,headers:{location:'/article'},body:Readable.from([])}:page('<title>Article</title>')}});
 assert.equal(result.url,'https://example.com/article');
 await assert.rejects(()=>articleHtml('https://example.com/',{resolve:async host=>host==='example.com'?resolve():[{address:'169.254.169.254',family:4}],request:async()=>({status:302,headers:{location:'http://169.254.169.254/'},body:Readable.from([])})}));
 await assert.rejects(()=>articleHtml('http://example.com/',{resolve:async()=>[...(await resolve()),{address:'10.0.0.1',family:4}],request:async()=>page('no')}));
});
test('oversized, compressed, non-HTML, error responses and redirect loops stop cleanly',async()=>{
 for(const response of [page('x',{'content-type':'application/pdf'}),page('x',{'content-encoding':'gzip'}),page('x',{'content-length':'2000000'}),page('x'.repeat(1048577)),{...page('denied'),status:403}])await assert.rejects(()=>articleHtml('https://example.com/',{resolve,request:async()=>response}));
 let sent=0;await assert.rejects(()=>articleHtml('https://example.com/',{resolve,request:async()=>{sent++;return {status:302,headers:{location:'/loop'},body:Readable.from([])}}}));assert.equal(sent,4);
});
