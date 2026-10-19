import test from 'node:test';
import assert from 'node:assert/strict';
import {environmentProfile} from '../src/domain/viewer-environment.js';
test('display presets separate residential and highway without inferring housing on motorways',()=>{
 assert.equal(environmentProfile('auto',{environmentType:'motorway_link'}).height,0);
 assert.equal(environmentProfile('auto',{environmentType:'residential'}).kind,'residential');
 assert.ok(environmentProfile('residential').offset>=60);
 assert.equal(environmentProfile('highway',{environmentType:'residential'}).height,0);
});
import {resolveEnvironment,inferredEnvironment,environmentKinds} from '../src/domain/viewer-environment.js';
test('explicit scene presets override inference while per-road choices stay isolated',()=>{
 assert.equal(resolveEnvironment({environmentType:'motorway'},undefined,'school'),'school');
 assert.equal(resolveEnvironment({environmentType:'town'},undefined,'park'),'park');
 assert.equal(resolveEnvironment({environmentType:''},undefined,'hospital'),'hospital');
 assert.equal(resolveEnvironment({environmentType:'unknown'},'industrial'),'industrial');
 assert.equal(resolveEnvironment({environmentType:'rural'}),'rural');
 assert.equal(resolveEnvironment({environmentType:'town'},'industrial','park'),'industrial');
 assert.equal(resolveEnvironment({environmentType:'motorway'},undefined,'auto'),'highway');
 assert.equal(resolveEnvironment({environmentType:'town'},undefined,'auto'),'city');
 assert.equal(inferredEnvironment('unknown'),null);
 for(const kind of Object.keys(environmentKinds))for(const value of Object.values(environmentProfile(kind)).filter(v=>typeof v==='number'))assert(Number.isFinite(value));
});
