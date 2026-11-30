import test from 'node:test';
import assert from 'node:assert/strict';
import {validateImageContainer} from '../scripts/render-image-validation.mjs';
import {pngImage} from './fixtures/png-image.js';
test('PNG image validation rejects a GLB payload containing only an image tail',()=>{assert.doesNotThrow(()=>validateImageContainer(pngImage(),'image/png','image'));assert.throws(()=>validateImageContainer(Buffer.from('a204a8c7520000000049454e44ae426082','hex'),'image/png','image'),/signature/);});
test('PNG chunk integrity rejects truncated data and changed compressed bytes',()=>{const valid=pngImage();assert.throws(()=>validateImageContainer(valid.subarray(0,valid.length-3),'image/png','image'),/Truncated|length/);const changed=Buffer.from(valid);changed[44]^=1;assert.throws(()=>validateImageContainer(changed,'image/png','image'),/checksum/);});
