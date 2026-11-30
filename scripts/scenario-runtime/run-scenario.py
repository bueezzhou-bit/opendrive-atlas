"""Execute the pinned esmini C API in an isolated headless process; never invoke source scripts."""
import ctypes as c
import json
import math
import os
import time as wall_time
from pathlib import Path
import sys

class State(c.Structure):
    _fields_ = [(n,t) for n,t in [
        ('id',c.c_int),('model_id',c.c_int),('ctrl_type',c.c_int),
        *[(n,c.c_double) for n in ['timestamp','x','y','z','h','p','r']],
        ('roadId',c.c_uint32),('junctionId',c.c_uint32),('t',c.c_double),('laneId',c.c_int),
        *[(n,c.c_double) for n in ['laneOffset','s','speed','centerOffsetX','centerOffsetY','centerOffsetZ','width','length','height']],
        ('objectType',c.c_int),('objectCategory',c.c_int),('wheel_angle',c.c_double),('wheel_rot',c.c_double),('visibilityMask',c.c_int)]]

class RoadInfo(c.Structure):
    _fields_ = [(n,c.c_double) for n in ['x','y','z','local_x','local_y','local_z','angle','heading','pitch','roll','trail_heading','curvature','speed_limit']] + [('roadId',c.c_uint32),('junctionId',c.c_uint32),('laneId',c.c_int)] + [(n,c.c_double) for n in ['laneOffset','s','t']] + [(n,c.c_int) for n in ['road_type','road_rule','lane_type']] + [('trail_wheel_angle',c.c_double)]

class LightState(c.Structure):
    _fields_ = [('mode', c.c_int), ('emitting', c.c_bool)]

def main():
    job=Path(sys.argv[1]).resolve(); config=json.loads((job/'config.json').read_text(encoding='utf-8'))
    os.chdir(job)
    library=Path(config['library']).resolve()
    if os.name=='nt': os.add_dll_directory(str(library.parent))
    lib=c.CDLL(str(library))
    lib.SE_SetLogFilePath.argtypes=[c.c_char_p];lib.SE_SetLogFilePath(str(job/'engine.log').encode())
    lib.SE_LogToConsole.argtypes=[c.c_bool];lib.SE_LogToConsole(False)
    lib.SE_SetSeed.argtypes=[c.c_uint];lib.SE_SetSeed(0)
    if config.get('preserveTrajectoryVertices'):
        lib.SE_SetOptionValue.argtypes=[c.c_char_p,c.c_char_p]
        lib.SE_SetOptionValue.restype=c.c_int
        if lib.SE_SetOptionValue(b'traj_filter',b'0')!=0:
            raise RuntimeError('esmini 无法关闭轨迹点合并')
    lib.SE_Init.argtypes=[c.c_char_p,c.c_int,c.c_int,c.c_int,c.c_int]
    lib.SE_GetSimulationTime.restype=c.c_double
    lib.SE_StepDT.argtypes=[c.c_double]
    lib.SE_GetRoadInfoAtDistance.argtypes=[c.c_int,c.c_double,c.POINTER(RoadInfo),c.c_int,c.c_bool]
    lib.SE_GetObjectState.argtypes=[c.c_int,c.POINTER(State)]
    lib.SE_GetObjectName.argtypes=[c.c_int];lib.SE_GetObjectName.restype=c.c_char_p
    lib.SE_GetObjectTypeName.argtypes=[c.c_int];lib.SE_GetObjectTypeName.restype=c.c_char_p
    lib.SE_GetRoadIdString.argtypes=[c.c_uint32];lib.SE_GetRoadIdString.restype=c.c_char_p
    lib.SE_GetParameterString.argtypes=[c.c_char_p,c.POINTER(c.c_char_p)];lib.SE_GetParameterString.restype=c.c_int
    lib.SE_SetParameterString.argtypes=[c.c_char_p,c.c_char_p]
    lib.SE_GetParameterInt.argtypes=[c.c_char_p,c.POINTER(c.c_int)]
    program=config.get('signals',{}); controllers=program.get('controllers',[]); signal_items=program.get('signals',[])
    observations=config.get('ruleObservations')
    if observations:
        lib.SE_GetObjectLightState.argtypes=[c.c_int,c.c_int,c.POINTER(LightState)]
        lib.SE_GetObjectLightState.restype=c.c_int
    execution_elements={}; execution_events=0; last_transition=0.0
    motion_actions=config.get('motionActions',[]);motion_counts={};motion_kind_counts={};motion_previous={}
    for action in motion_actions:
        if action.get('initial'):
            for actor in action['actors']:
                motion_counts[actor]=motion_counts.get(actor,0)+1;motion_kind_counts[(actor,action['kind'])]=motion_kind_counts.get((actor,action['kind']),0)+1
    action_counters={a['name']:a['counter'] for a in program.get('actions',[])};action_counts={}
    callback_type=c.CFUNCTYPE(None,c.c_char_p,c.c_int,c.c_int,c.c_char_p)
    @callback_type
    def storyboard(name,kind,state,full_path):
        nonlocal execution_events, last_transition
        element_name=name.decode('utf-8'); element_path=full_path.decode('utf-8').replace('::','/')
        element_key=(kind,element_path)
        if element_key not in execution_elements and len(execution_elements)<4096:
            execution_elements[element_key]={'name':element_name,'path':element_path,'kind':kind,'started':False,'completed':False}
        if element_key in execution_elements:
            at=lib.SE_GetSimulationTime()
            record=execution_elements[element_key]; record['state']=state; record['time']=at
            record['started']=record['started'] or state==2
            record['completed']=record['completed'] or state==3
            execution_events+=1; last_transition=at
        # Pinned native enum: ACTION=7, RUNNING=2. Count repeated executions, including identical phase commands.
        key=action_counters.get(name.decode('utf-8'))
        if key and kind==7 and state==2: action_counts[key]=action_counts.get(key,0)+1
        if kind==7 and state in (2,3):
            action_name=name.decode('utf-8');path=full_path.decode('utf-8').replace('::','/')
            for action in motion_actions:
                if action['name']!=action_name or action.get('pathSuffix') and not path.endswith(action['pathSuffix']): continue
                for actor in action['actors']:
                    if not (action.get('initial') and state==2 and motion_counts.get(actor,0)>0):
                        motion_counts[actor]=max(0,motion_counts.get(actor,0)+(1 if state==2 else -1));key=(actor,action['kind']);motion_kind_counts[key]=max(0,motion_kind_counts.get(key,0)+(1 if state==2 else -1))
    lib.SE_RegisterStoryBoardElementStateChangeCallback.argtypes=[callback_type]
    # SE_Init clears storyboard callbacks and executes time-zero actions before returning.
    # The declaration hook runs after that reset and before Init/first-step actions.
    init_callback_type=c.CFUNCTYPE(None,c.c_void_p)
    @init_callback_type
    def register_storyboard_before_init(_):
        lib.SE_RegisterStoryBoardElementStateChangeCallback(storyboard)
    lib.SE_RegisterParameterDeclarationCallback.argtypes=[init_callback_type,c.c_void_p]
    lib.SE_RegisterParameterDeclarationCallback(register_storyboard_before_init,None)
    def text(name):
        value=c.c_char_p()
        if lib.SE_GetParameterString(name.encode(),c.byref(value))!=0: raise RuntimeError('无法读取信号桥接参数 '+name)
        return value.value.decode('utf-8') if value.value else ''
    def counter(name):
        return action_counts.get(name,0)
    def update_signals(time):
        states={}; phases={}
        for item in controllers:
            command=text(item['command']);count=counter(item['counter'])
            if command and (command!=item.get('previousCommand') or count!=item.get('previousCounter')):
                item['phaseIndex']=next(i for i,p in enumerate(item['phases']) if p['name']==command);item['phaseStart']=time
            item['previousCommand']=command;item['previousCounter']=count
            item.setdefault('phaseIndex',0);item.setdefault('phaseStart',item.get('delay',0))
            while time-item['phaseStart']>=item['phases'][item['phaseIndex']]['duration']-1e-9:
                item['phaseStart']+=item['phases'][item['phaseIndex']]['duration'];item['phaseIndex']=(item['phaseIndex']+1)%len(item['phases'])
            phase=item['phases'][item['phaseIndex']];phases[item['name']]=phase['name'];states.update(phase['states']);lib.SE_SetParameterString(item['var'].encode(),phase['name'].encode())
        for item in signal_items:
            command=text(item['command']);count=counter(item['counter'])
            if command and (command!=item.get('previousCommand') or count!=item.get('previousCounter')): item['forced']=command
            item['previousCommand']=command;item['previousCounter']=count
            value=item.get('forced',states.get(item['id'],item.get('default','green')));states[item['id']]=value;lib.SE_SetParameterString(item['var'].encode(),value.encode())
        return states,phases
    try:
        if lib.SE_Init(str(job/'scenario.xosc').encode(),0,0,0,0)!=0: raise RuntimeError('esmini 无法初始化场景；检查来源地图、目录和动作定义')
        lib.SE_RegisterStoryBoardElementStateChangeCallback(storyboard)
        entities={};frames=[];step=.01;duration=config['duration'];quit_flag=False;references=set(config.get('referenceNames',[]))
        automatic=config.get('automaticExecution')
        stop_policy=config.get('terminationPolicy')
        maximum=duration if stop_policy else automatic['maxDuration'] if automatic else duration
        started_wall=wall_time.monotonic(); limit=duration; termination='resource-limit' if stop_policy=='stop-trigger' else 'configured-limit' if stop_policy=='configured-limit' else 'duration-limit'
        required=automatic.get('requiredElements',[]) if automatic else []
        for frame in range(int(maximum/step)+1):
            time=lib.SE_GetSimulationTime();signal_states,phase_states=update_signals(time)
            states=[]
            if lib.SE_GetNumberOfObjects()>64: raise RuntimeError('场景动态参与者超过 64 个上限')
            for index in range(lib.SE_GetNumberOfObjects()):
                identifier=lib.SE_GetId(index);s=State()
                if lib.SE_GetObjectState(identifier,c.byref(s))!=0: raise RuntimeError('无法读取参与者状态')
                if s.ctrl_type!=0: raise RuntimeError('预览不支持外部/自定义控制器')
                name=lib.SE_GetObjectName(identifier).decode('utf-8')
                if name not in entities: entities[name]={'name':name,'model':lib.SE_GetObjectTypeName(identifier).decode('utf-8'),'referenceOnly':name in references,'category':({0:'car',1:'van',2:'truck',3:'truck',4:'truck',5:'bus',6:'motorcycle',7:'bicycle'}.get(s.objectCategory,'other') if s.objectType==1 else 'pedestrian' if s.objectType==2 else 'obstacle'),'dimensions':{'length':s.length,'width':s.width,'height':s.height},'center':[s.centerOffsetX,s.centerOffsetY,s.centerOffsetZ]}
                values=[s.x,s.y,s.z,s.h,s.p,s.r,s.speed,s.wheel_angle,s.wheel_rot,s.width,s.length,s.height,s.centerOffsetX,s.centerOffsetY,s.centerOffsetZ]
                if not all(math.isfinite(v) for v in values): raise RuntimeError('场景产生非有限坐标或速度')
                probe=RoadInfo();road_heading=s.h
                if name not in references and s.roadId!=0xffffffff and lib.SE_GetRoadInfoAtDistance(identifier,0,c.byref(probe),1,False)>=0 and math.isfinite(probe.heading):
                    road_heading=probe.heading+(math.pi if math.cos(s.h-probe.heading)<0 else 0)
                active=motion_counts.get(name,0)>0 or motion_counts.get('*',0)>0
                previous=motion_previous.get(name);lateral=previous['lateral'] if previous else 0.0
                if previous and (active or previous['active']):
                    delta_h=math.atan2(math.sin(road_heading-previous['heading']),math.cos(road_heading-previous['heading']))
                    h=previous['heading']+delta_h*.5
                    lateral+=(s.y-previous['y'])*math.cos(h)-(s.x-previous['x'])*math.sin(h)
                motion_previous[name]={'lateral':lateral,'heading':road_heading,'x':s.x,'y':s.y,'active':active}
                source_road={}
                if s.roadId!=0xffffffff and all(math.isfinite(v) for v in [s.s,s.t,s.laneOffset]):
                    road_name=lib.SE_GetRoadIdString(s.roadId)
                    if road_name:
                        source_road={'sourceRoadId':road_name.decode('utf-8'),'sourceLaneId':s.laneId,'sourceS':s.s,'sourceT':s.t,'sourceLaneOffset':s.laneOffset}
                lights={}
                if observations and (frame%5==0 or frame==int(maximum/step) or lib.SE_GetQuitFlag()):
                    for observation in observations['lights']:
                        if observation['actor']!=name: continue
                        light=LightState()
                        if lib.SE_GetObjectLightState(identifier,observation['index'],c.byref(light))!=0:
                            raise RuntimeError('无法读取原生灯光状态 '+name+':'+observation['type'])
                        lights[observation['type']]={'mode':light.mode,'emitting':bool(light.emitting)}
                states.append({'name':name,**source_road,'localLateral':lateral,'referenceHeading':road_heading,'localActionActive':active,'localSteering':motion_kind_counts.get((name,'lateral'),0)>0 or motion_kind_counts.get(('*','lateral'),0)>0,'position':[s.x,s.z,-s.y],'heading':s.h,'pitch':s.p,'roll':s.r,'speed':s.speed,'steer':s.wheel_angle,'wheel':s.wheel_rot,'visible':bool(s.visibilityMask&1) and name not in references,**({'lights':lights} if lights else {})})
            if frame%5==0 or frame==int(maximum/step) or lib.SE_GetQuitFlag():
                rule_states={item['name']:text(item['name']) for item in observations['states']} if observations else None
                if rule_states and any(len(value)>256 for value in rule_states.values()):
                    raise RuntimeError('模板状态轨道的原生返回值超过长度限制')
                frames.append({'time':round(time,8),'states':states,'signals':signal_states,'controllers':phase_states,**({'ruleStates':rule_states} if rule_states is not None else {})})
            if lib.SE_GetQuitFlag(): quit_flag=True;termination='natural-end';break
            if automatic and wall_time.monotonic()-started_wall>=automatic['wallSeconds']:
                termination='round-budget';break
            if time>=limit-1e-8:
                relevant=[e for e in execution_elements.values() if any(e['name']==r['name'] and e['kind']==r['kind'] and (not r.get('pathSuffix') or e['path'].endswith(r['pathSuffix'])) for r in required)]
                progressing=any(e['started'] and (e['state']==2 or e['time']>=limit-30) for e in relevant)
                if stop_policy or not automatic or not progressing or limit>=maximum: break
                limit=min(maximum,limit+30)
            if frame<int(maximum/step) and lib.SE_StepDT(step)!=0: raise RuntimeError('场景执行失败')
        result={'engine':'esmini 3.9.0','step':.05,'engineStep':step,'duration':frames[-1]['time'],'ended':quit_flag,'entities':list(entities.values()),'frames':frames,
                'executionEvidence':{'model':'storyboard-events-v1','elements':list(execution_elements.values()),'events':execution_events,'lastTransition':last_transition,'termination':termination}}
        if observations: result['ruleObservationModel']=observations['model']
        (job/'result.json').write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False),encoding='utf-8')
    finally: lib.SE_Close()

if __name__=='__main__':
    try: main()
    except Exception as error:
        print(str(error),file=sys.stderr);sys.exit(1)
