import assert from 'node:assert/strict';
import {validEndpoint,pushRequest,vapidPublic} from '../worker/push.mjs';
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
const endpoint='https://fcm.googleapis.com/fcm/send/demo-test';
assert.equal(validEndpoint(endpoint),true);
for(const bad of ['http://fcm.googleapis.com/fcm/send/test','https://fcm.googleapis.com.evil.example/fcm/send/test','https://user@fcm.googleapis.com/fcm/send/test','https://fcm.googleapis.com:8888/fcm/send/test'])assert.equal(validEndpoint(bad),false);
const result=await pushRequest(endpoint,jwk,async(url,opts)=>{
 assert.equal(url,endpoint);assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');assert.equal(opts.body,undefined);
 const [,token,key]=opts.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
 assert.equal(key,vapidPublic(jwk));const [header,payload,signature]=token.split('.');
 assert.equal(JSON.parse(Buffer.from(payload,'base64url')).aud,new URL(endpoint).origin);
 assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(signature,'base64url'),new TextEncoder().encode(header+'.'+payload)),true);
 return new Response(null,{status:201})
});
assert.equal(result,'accepted');
assert.equal(await pushRequest(endpoint,jwk,async()=>new Response(null,{status:410})),'expired');
assert.equal(await pushRequest(endpoint,jwk,async()=>{throw Error('offline')}),'network_error');
console.log('PASS: endpoint filtering, VAPID signed JWT, payload-free push request, response handling (mock transport)');
