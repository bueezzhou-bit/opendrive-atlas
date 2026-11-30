import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXml} from '../src/domain/xml-lite.js';
import {describeScenarioBehavior} from '../src/domain/scenario-behavior.js';
test('all commands and parameter references survive compound Actions with actor binding',()=>{
 const root=parseXml('<OpenSCENARIO><Storyboard><Init><Actions><Private entityRef="Ego"><PrivateAction><TeleportAction><Position/></TeleportAction></PrivateAction></Private></Actions></Init><Story><Act><ManeuverGroup><Actors><EntityRef entityRef="Other"/></Actors><Maneuver><Event name="merge"><Action name="move"><PrivateAction><LongitudinalAction><SpeedAction><SpeedActionTarget><AbsoluteTargetSpeed value="$speed"/></SpeedActionTarget></SpeedAction></LongitudinalAction><RoutingAction><FollowTrajectoryAction/></RoutingAction></PrivateAction></Action></Event></Maneuver></ManeuverGroup></Act></Story></Storyboard></OpenSCENARIO>');
 const result=describeScenarioBehavior(root,null,v=>v==='$speed'?12:null);assert.equal(result.commands.length,2);assert.deepEqual(result.commands[0].actors,['Ego']);assert.deepEqual(result.commands[1].actors,['Other']);assert.equal(result.commands[1].event,'merge');assert(result.commands[1].types.includes('SpeedAction'));assert(result.commands[1].types.includes('FollowTrajectoryAction'));assert.equal(result.commands[1].parameter_references[0].resolved_number,12);assert.equal(result.commands[1].trigger_verified,false);
});
test('visible gaps are excluded from displacement rates and same-road lane transitions remain observations',()=>{
 const state=(x,visible,lane=-1,road=1)=>({name:'Ego',position:[x,0,0],heading:0,speed:1,visible,sourceLaneId:lane,sourceRoadId:road});
 const run={entities:[{name:'Ego'}],frames:[{time:0,states:[state(0,true)]},{time:1,states:[state(1,true,-2)]},{time:2,states:[state(100,false)]},{time:3,states:[state(200,true,-3)]},{time:4,states:[state(201,true,-4,2)]}]};
 const motion=describeScenarioBehavior(null,run).reference_motion[0];assert.equal(motion.samples,4);assert.equal(motion.continuous_intervals,2);assert.equal(motion.path_distance_m,2);assert.equal(motion.source_lane_transitions.length,1);assert.equal(motion.source_lane_transitions[0].to_lane,-2);
});
