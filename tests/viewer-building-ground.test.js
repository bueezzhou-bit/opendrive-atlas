import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {drapeBuildings} from '../src/web/viewer-building-ground.js';

test('building grounding respects layer transforms, coverage and source heights',()=>{
  const terrain=new THREE.Group(),gis=new THREE.Group();
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(20,20),new THREE.MeshBasicMaterial());
  mesh.rotation.x=-Math.PI/2;terrain.add(mesh);terrain.position.set(100,40,80);
  gis.position.set(100,7,80);gis.rotation.y=.3;
  const inside={base:2,rings:[[[-1,-1],[1,-1],[1,1],[-1,1]]]},outside={base:3,rings:[[[100,100],[101,100],[101,101]]]};
  const input={buildings:[inside,outside]},result=drapeBuildings(THREE,input,gis,terrain);
  assert.ok(Math.abs(result.buildings[0].base-33)<1e-8);
  assert.equal(result.buildings[1],outside);assert.equal(inside.base,2);
  mesh.geometry.dispose();mesh.material.dispose();
});
