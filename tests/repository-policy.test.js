import test from 'node:test';
import assert from 'node:assert/strict';
import {forbiddenRepositoryPath,sensitiveMatches} from '../scripts/check-repository.mjs';
test('repository policy rejects nested credentials/environments/build logs while retaining bundled runtime resources',()=>{
 for(const name of ['.env','config/.env.production','nested/node_modules/file.js','tools/.venv/bin/python','venv/lib.py','runtime-config.json','nested/auth.json','config/secrets.yaml','build/index.js','dist/index.html','logs/runtime.log','keys/service.pem','data/private.sqlite3','x/.npmrc','nested/.aws/credentials','.playwright-cli/capture.yml','deliverables/report.pdf','src/web/assets/scenario-assessments/case.json.gz','src/web/assets/scenario-labels/cases/archive.json.gz','src/web/assets/scenario-library/.backup/source.xosc'])assert(forbiddenRepositoryPath(name),name);
 for(const name of ['src/domain/atlas-project-codec.js','docs/deployment-windows.md','vendor/scenario/esmini-3.9.0/esmini/bin/esminiLib.dll','src/web/assets/route-car/model3-source.glb','repository-assets.json'])assert(!forbiddenRepositoryPath(name),name);
});
test('secret matches are redacted and synthetic exceptions bind to a specific file/rule/digest',async()=>{
 const token=['ghp','a'.repeat(36)].join('_'),source='const value = "'+token+'";',found=sensitiveMatches('example.js',source);assert.equal(found[0].rule,'github-token');assert(!JSON.stringify(found).includes(token));const {createHash}=await import('node:crypto'),digest=createHash('sha256').update(token).digest('hex'),exception={path:'fixture.js',rule:'github-token',digest};assert.equal(sensitiveMatches('fixture.js',source,[exception]).length,0);assert.equal(sensitiveMatches('production.js',source,[exception]).length,1);
});
