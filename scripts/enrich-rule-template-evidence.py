"""Build traceable reference metadata without changing executable scenario bytes."""
import argparse
import hashlib
import json
import re
import xml.etree.ElementTree as ET
from datetime import date
from difflib import SequenceMatcher
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'src/web/assets/scenario-library'


def text(value):
    return str(value).strip() if value is not None else ''


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf8'))


def save_json(path, value):
    Path(path).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def normalized(value):
    return re.sub(r'[\W_]+', '', value).replace('车辆', '车').replace('机动车', '车')


def read_references(path, number, decisions):
    workbook = openpyxl.load_workbook(path, data_only=False)
    source_hash = digest(path)
    records, supplements = [], []
    for sheet in workbook:
        if number == 1 and not re.match(r'\d+\.', sheet.title):
            continue
        merged = {}
        for area in sheet.merged_cells.ranges:
            value = sheet.cell(area.min_row, area.min_col).value
            for row in range(area.min_row, area.max_row + 1):
                for column in range(area.min_col, area.max_col + 1):
                    merged[row, column] = value
        def cell(row, column):
            return text(merged.get((row, column), sheet.cell(row, column).value))
        for row in range(3 if number == 1 else 2, sheet.max_row + 1):
            if number == 1 and sheet.title.startswith('13.'):
                title = cell(row, 1)
                if title and title != '场景':
                    supplements.append(dict(source='book-1', sheet=sheet.title, row=row,
                        title=title, egoSpeed=cell(row, 3), targetSpeed=cell(row, 4), criteria=cell(row, 5)))
                continue
            identifier = cell(row, 1 if number == 1 else 2)
            if number == 1 and not re.match(r'^[123]\.\d+-\d+', identifier):
                continue
            title = cell(row, 6 if number == 1 else 4)
            if not title or not identifier:
                continue
            record = dict(key=f'book-{number}:{sheet.title}:{row}', source=f'book-{number}',
                sheet=sheet.title, row=row, sourceId=identifier, title=title,
                category=cell(row, 2 if number == 1 else 7),
                description=cell(row, 7 if number == 1 else 5),
                steps=cell(row, 15 if number == 1 else 9),
                criteria=cell(row, 16 if number == 1 else 10))
            if number == 1:
                record.update(legalSource=cell(row, 3), legalQuote=cell(row, 4),
                    interpretation=cell(row, 5), layers=[cell(row, c) for c in range(8, 14)])
                primary = re.match(r'^([12])\.(\d+)-', identifier)
                record['articleKeys'] = ([('law' if primary[1] == '1' else 'regulation') + ':' + primary[2]] if primary else [])
                for match in re.finditer(r'《(?:中华人民共和国)?道路交通安全法(实施条例)?》第([一二三四五六七八九十百零]+)条', record['legalQuote']):
                    record['articleKeys'].append(('regulation' if match[1] else 'law') + ':' + str(chinese_number(match[2])))
                record['articleKeys'] = sorted(set(record['articleKeys']))
            else:
                # Historical vehicle-test outcomes are deliberately not imported as Atlas evidence.
                record.update(egoSpeed=cell(row, 6), sourceScenario=cell(row, 3),
                    amendment=cell(row, 19), articleKeys=[], applicability='无人配送车参考；城市、规则版本待确认')
                entry_direction = re.search(r'主车自([东南西北])口', record['description'])
                signal_direction = re.search(r'([东南西北])口交通灯', record['description'])
                if entry_direction and signal_direction and entry_direction[1] != signal_direction[1]:
                    decision = next((d for d in decisions if d.get('source') == f'book-{number}' and
                        d.get('sourceSha256') == source_hash and d.get('sheet') == sheet.title and row in d.get('rows', [])), None)
                    if decision:
                        record['sourceClarification'] = decision['displayText']
                        record['decisionId'] = decision['id']
                    else:
                        record['sourceWarning'] = '原表主车进口与灯组口名称不同；需按路口图与信号机 ID 核对，不按方向文字自动绑定。'
            records.append(record)
    return records, supplements


def chinese_number(value):
    digits = dict(zip('零一二三四五六七八九', range(10)))
    total, current = 0, 0
    for char in value:
        if char in digits:
            current = digits[char]
        elif char in '十百':
            total += (current or 1) * {'十': 10, '百': 100}[char]
            current = 0
    return total + current


TOPICS = ['人行横道', '非机动车', '行人', '红灯', '绿灯', '黄灯', '停止线', '左转', '右转',
    '环形', '掉头', '倒车', '超车', '会车', '停车', '起步', '变更车道', '跟车', '限速',
    '交警', '铁路', '施工', '雾', '雨', '雪', '沙尘', '冰雹', '夜间', '远光', '近光',
    '喇叭', '窄路', '窄桥', '急弯', '陡坡', '拥堵', '故障', '车门', '高速', '应急', '障碍']

# All expressions in a row must hold. A shared article or word alone cannot establish a scenario match.
REFERENCE_TERMS = {
    1: ['靠右|右侧通行'], 2: ['专用车道|公交.*车道'], 3: ['交警|交通警察'],
    4: ['没有交通信号|无信号'], 5: ['限制通行|禁止通行|疏导'], 6: ['交通管制'],
    7: ['最高限速'], 8: ['没有限速标志'], 9: ['夜间'], 10: ['危险路段'],
    11: ['雾|雨|雪|结冰|冰雹|沙尘'], 12: ['前方.*车.*行驶|跟车|前车'],
    13: ['前车.*左转|前车.*掉头|前车.*超车'], 14: ['会车|对面来车'],
    15: ['警车|消防车|救护车|工程救险车'], 16: ['不得超车|禁止超车|市区交通流量大|铁路道口|窄桥'],
    17: ['(?<!非)灯控|信号灯'], 18: ['让行标志|优先通行标志|停车让行|减速让行'],
    19: ['优先通行标线|让行标线'], 20: ['非灯控|无信控|没有交通信号|无交通信号'],
    21: ['缓慢行驶|排队|缓行'], 22: ['人行横道'], 23: ['人行横道', '行人'],
    24: ['行人', '无人行横道|没有人行横道|横过道路'], 25: ['故障', '闪光|报警灯'],
    26: ['故障', '停车|停放'], 27: ['故障', '报警'], 28: ['紧急任务', '避让|让行'],
    29: ['作业车|养护车|工程.*施工'], 30: ['人行道', '停车|停放'], 31: ['停车位|停车泊位'],
    32: ['临时停车', '妨碍'], 33: ['交通事故', '停车'], 34: ['绿灯'],
    35: ['黄灯', '已过停止线|已越过停止线'], 36: ['红灯', '停车|停止|等待'],
    37: ['转', '直行车辆|行人'], 38: ['圆形红灯', '右转'],
    39: ['车道信号|车道灯', '绿'], 40: ['车道信号|车道灯', '红'], 41: ['闪烁黄灯|黄灯闪烁'],
    42: ['铁路', '交替闪烁'], 43: ['铁路', '一个红灯|单个红灯'], 44: ['铁路', '红灯熄灭'],
    45: ['变道|变更车道'], 46: ['最高限速'], 47: ['没有.*中心线', '城市道路'],
    48: ['没有.*中心线', '公路'], 49: ['只有1条|只有一条', '城市道路'], 50: ['只有1条|只有一条', '公路'],
    51: ['进出非机动车道'], 52: ['铁路道口'], 53: ['急弯|窄路|窄桥'], 54: ['下陡坡'],
    55: ['雾|雨|雪|冰雹|沙尘', '50米以内|50m以内'], 56: ['冰雪|泥泞'],
    57: ['超车'], 58: ['超车信号|后车.*超车|超车.*后车'], 59: ['会车', '无中心|无分隔|无道路中心'],
    60: ['障碍', '会车'], 61: ['会车', '坡|山路'], 62: ['夜间', '会车'],
    63: ['夜间', '窄路|窄桥', '非机动车'], 64: ['禁止掉头|禁止左转'], 65: ['铁路道口|人行横道|桥梁|急弯|陡坡|隧道', '掉头'],
    66: ['掉头', '妨碍|让行'], 67: ['安全倒车|安全.*倒车'], 68: ['不得倒车|禁止倒车'],
    69: ['划有导向车道'], 70: ['环形|环岛'], 71: ['左转'], 72: ['夜间', '路口'],
    73: ['停止线', '红灯|停止信号'], 74: ['右转', '前车', '等候'],
    75: ['无导向|圆形', '左转|右转', '直行车辆'], 76: ['无导向|圆形', '右转', '左转'],
    77: ['优先通行标志|让行标志|停车让行|减速让行'], 78: ['非灯控|无信控|没有信号', '右方'],
    79: ['非灯控|无信控|没有信号', '转', '直行车辆'], 80: ['非灯控|无信控|没有信号', '右转', '左转'],
    81: ['阻塞|堵塞|拥堵'], 82: ['排队|缓行|缓慢行驶', '穿插|超越'], 83: ['人行横道', '停车'],
    84: ['网状线'], 85: ['左转向灯'], 86: ['右转向灯'],
    87: ['夜间', '没有路灯|无路灯'], 88: ['照明不良'], 89: ['雾|雨|雪|冰雹|沙尘', '灯'],
    90: ['跟车|前车', '远光'], 91: ['夜间', '急弯|坡路|拱桥|人行横道|非灯控|无信控'],
    92: ['急弯|坡道顶端|视距'], 93: ['紧急情况'], 94: ['车门|车厢'], 95: ['禁鸣|禁止鸣喇叭'],
    96: ['禁停'], 97: ['隔离设施|隔离带', '停车'], 98: ['人行横道', '停车'], 99: ['施工', '停车'],
    100: ['路口|铁路道口|急弯|窄路|桥梁|陡坡|隧道', '50米|50m', '停车'],
    101: ['汽车站|急救站|加油站|消防栓|消防队', '30米|30m', '停车'],
    102: ['漫水'], 103: ['非机动车', '借道|借用'], 104: ['施工作业'],
    105: ['高速|快速路'], 106: ['占用非机动车道|占用人行道|占道通行'], 107: ['并排'],
    108: ['高峰'], 109: ['最右侧机动车道'], 110: ['没有划分车道|没有中心线|无中心线', '通行'],
    111: ['恶劣天气', '停车'],
}


def rank(rule, record, article_key):
    if record['source'] == 'book-1' and article_key not in record['articleKeys']:
        return 0
    title = rule['title'].replace('交通警察', '交警')
    reference = (record['title'] + ' ' + record['description']).replace('交通警察', '交警')
    conditions = REFERENCE_TERMS[int(rule['id'][3:])]
    if not all(re.search(pattern, reference) for pattern in conditions):
        return 0
    a, b = normalized(title), normalized(reference)
    overlap = sum(min(a.count(a[i:i+2]), b.count(a[i:i+2])) for i in range(max(0, len(a)-1))) / max(1, len(a)-1)
    topic = [word for word in TOPICS if word in title]
    score = min(1, overlap) * .55 + SequenceMatcher(None, a, normalized(record['title'])).ratio() * .25
    if topic:
        score += .2 * sum(word in reference for word in topic) / len(topic)
    if record['source'] == 'book-2' and score < .3:
        return 0
    return round(score, 4)


def subcategory(rule):
    number = int(rule['id'][3:])
    explicit = [
        (range(34, 37), '机动车信号灯'), ([39, 40], '车道信号灯'), ([41], '闪光警告信号'),
        ([42, 43, 44], '铁路道口信号'), ([3], '交通警察现场指挥'), ([5, 6], '临时通行管制'),
        ([17, 37, 38, 69, 71, 72, 73, 74, 75, 76], '信控路口通行'),
        ([18, 19, 20, 77, 78, 79, 80], '无信控路口优先权'), ([70], '环形路口'), ([81], '路口阻塞'),
        ([7, 46], '标志标线限速'), ([8, 47, 48, 49, 50], '无标志道路限速'),
        ([9, 11, 55, 56], '光照天气与路面'), ([10, 52, 53, 54, 102], '特殊路况安全速度'),
        ([12], '跟车距离'), ([13, 14, 15, 16], '禁止超车条件'), ([21, 82], '排队缓行'),
        ([45], '变更车道'), ([57, 58], '超车与让超'), ([22, 23], '人行横道让行'),
        ([24], '无信号道路行人让行'), ([103], '借道非机动车让行'),
        ([25, 26, 27], '故障处置'), ([28], '紧急车辆避让'), ([33], '事故处置'),
        ([94], '车门车厢状态'), ([111], '超出设计运行条件处置'),
        ([30, 96, 97, 98, 99, 100, 101], '禁止停车位置与例外'), ([31], '停车泊位使用'),
        ([32], '临时停车'), ([83, 84], '排队等候禁停区'),
        ([59, 60, 61], '会车通行优先权'), ([62, 63], '夜间会车'),
        ([64, 65, 66], '掉头'), ([67, 68], '倒车'), ([85, 86], '转向灯'),
        ([87, 88, 89, 90], '近远光灯与天气灯光'), ([91, 92, 93, 95], '示警灯光与声响'),
        ([107], '并排行驶限制'), ([108], '时段限制'), ([105], '道路准入限制'),
        ([106, 109, 110], '配送车通行位置'), ([29], '作业车辆避让'), ([104], '施工路段通行'),
    ]
    for identifiers, label in explicit:
        if number in identifiers:
            return label
    title = rule['title']
    for token, label in [('铁路', '铁路道口'), ('交警', '现场指挥'), ('交通警察', '现场指挥'),
            ('人行横道', '人行横道'), ('行人', '行人交互'), ('非机动车', '非机动车交互'),
            ('掉头', '掉头'), ('倒车', '倒车'), ('停车', '停车与停放'), ('停放', '停车与停放'),
            ('会车', '会车'), ('超车', '超车'), ('信号', '信号控制'), ('灯亮', '信号控制'),
            ('灯闪', '信号控制'), ('转向灯', '转向灯'), ('灯光', '照明'), ('光灯', '照明'),
            ('限速', '限速'), ('天气', '环境限制'), ('气象', '环境限制'), ('雨', '环境限制'),
            ('雪', '环境限制'), ('施工', '施工路段'), ('故障', '故障处置'), ('路口', '交叉口通行'),
            ('车道', '车道使用')]:
        if token in title:
            return label
    return '一般通行要求'


def audit_package(rule, entry):
    scene_file, map_file = BASE / entry['scenario'], BASE / entry['map']
    scene, road_map = ET.parse(scene_file), ET.parse(map_file)
    review_file = scene_file.parent / 'repair-review.json'
    review = load_json(review_file) if review_file.exists() else None
    if review and (review.get('sceneSha256') != digest(scene_file) or review.get('mapSha256') != digest(map_file)):
        raise ValueError('Stale execution proof: ' + rule['id'])
    heads = {s.get('id'): road.get('id') for road in road_map.findall('road') for s in road.findall('signals/signal')}
    signal_refs = sorted({s.get('name') for s in scene.findall('.//TrafficSignalStateAction')})
    route_roads = entry['mapMatch']['roadIds']
    findings = []
    for reference in signal_refs:
        if reference not in heads:
            findings.append(dict(code='signal-not-on-map', message=f'XOSC 引用了信号 {reference}，但当前 XODR 未声明该信号；需要补齐并重新绑定。'))
        elif heads[reference] not in route_roads and not (review and review.get('native', {}).get('passed') and any(c['signalId'] == reference and c.get('actor') not in {None, 'Ego'} for c in review.get('controls', []))):
            findings.append(dict(code='signal-outside-route', message=f'信号 {reference} 在道路 {heads[reference]}，主车参考路线为 {"、".join(route_roads)}；尚未证明该灯约束主车，需核对灯组与进口方向。'))
    if re.search('夜间|照明|天气|雾|雨|雪|沙尘|冰雹|结冰|冰雪|漫水', rule['title']) and not scene.findall('.//EnvironmentAction'):
        findings.append(dict(code='environment-not-declared', message='测试项涉及光照、天气或路面条件，但 XOSC 未声明 EnvironmentAction；不能凭标题认定已实现。'))
    rail_lanes = [lane for lane in road_map.findall('.//lane') if lane.get('type') in {'rail', 'tram'}]
    if '铁路' in rule['title'] and not (rail_lanes and road_map.findall("junction[@type='crossing']")):
        findings.append(dict(code='railroad-not-declared', message='测试要求含铁路道口，但当前地图未声明铁路拓扑；需核对具体子用例并补齐道口设施。'))
    if '交通警察' in rule['title']:
        findings.append(dict(code='officer-input-unverified', message='有参考参与者不等于已实现交通警察手势输入；手势、优先关系与控制接口仍需验收。'))
    if re.search('报警|车门|车厢|鸣喇叭', rule['title']):
        findings.append(dict(code='vehicle-interface-unverified', message='该测试要求涉及车辆状态、声音或报警接口；轨迹回放不能证明这些接口动作符合要求。'))
    if review and review.get('native', {}).get('passed'):
        # These interfaces are intentionally local inputs, not evidence of real vehicle outputs.
        findings = [f for f in findings if f['code'] not in {'officer-input-unverified', 'vehicle-interface-unverified'}]
    return dict(sceneSha256=digest(scene_file), mapSha256=digest(map_file),
        native=entry['mapMatch']['native'], signalReferences=signal_refs, findings=findings,
        acceptance=review['acceptance'] if review else 'reference-only', executionReview=review)


CORRECTIONS = {
    'RR-030': ('人行道禁止停车（依法施划的停车泊位除外）', '补充《法》第五十六条明示的停车泊位例外，避免把禁令写成无例外。'),
    'RR-035': ('黄灯亮时已越过停止线的车辆可继续通行', '将“过线”明确为已越过停止线；未越线车辆不适用此例外。'),
    'RR-038': ('红灯右转不得妨碍被放行的车辆、行人', '原标题缺少通行前提；不得理解为红灯一律可以右转。'),
    'RR-039': ('车道绿箭头灯亮时按指示方向通行', '明确第四十条为车道信号灯，不与路口方向指示信号灯混淆。'),
    'RR-040': ('车道红叉或红箭头灯亮时禁止通行', '补全第四十条列举的红色箭头灯。'),
    'RR-065': ('铁路道口、人行横道等危险路段不得掉头', '“铁路道路”更正为“铁路道口”；完整禁止位置以第四十九条原文为准。'),
    'RR-078': ('无信控、无优先标志路口停车瞭望并让右方来车', '补全第五十二条第二项的适用前提、停车瞭望和让行方向。'),
}

CLAUSE_HINTS = {
    13: '第一项', 14: '第二项', 15: '第三项', 16: '第四项',
    34: '第一款第一项', 35: '第一款第二项', 36: '第一款第三项', 37: '第一款第一项的转弯让行条件', 38: '第三款的有条件右转通行',
    39: '第一项', 40: '第二项', 47: '第一项：城市道路 30 km/h', 48: '第一项：公路 40 km/h',
    49: '第二项：城市道路 50 km/h', 50: '第二项：公路 70 km/h',
    51: '第一项', 52: '第一项', 53: '第一项', 54: '第二项', 55: '第三项', 56: '第四项',
    60: '第二项', 61: '第三项、第四项（具体坡路或山路条件不同）', 62: '第五项', 63: '第五项',
    64: '第一款', 65: '第一款', 66: '第二款',
    69: '第一项', 70: '第二项：让已在路口内的机动车先行', 71: '第三项', 72: '第三项', 73: '第五项',
    74: '第六项', 75: '第七项', 76: '第七项', 77: '第一项', 78: '第二项', 79: '第三项', 80: '第四项',
    81: '第一款', 82: '第二款', 83: '第二款', 84: '第二款', 85: '第一项', 86: '第二项',
    94: '第一项', 95: '第八项', 96: '第一项', 97: '第一项', 98: '第一项', 99: '第一项', 100: '第二项', 101: '第三项',
    103: '第二款：非机动车受阻借道时，机动车应减速让行',
}


def main():
    parser = argparse.ArgumentParser()
    for name in ['book1', 'book2', 'laws', 'output']:
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    output = Path(args.output); output.mkdir(parents=True, exist_ok=True)
    rules = load_json(BASE / 'road-rules-outline.json')
    index = load_json(BASE / 'road-rules/index.json')
    specifications = load_json(BASE / 'road-rules/specifications.json')
    laws = load_json(args.laws)
    decisions = load_json(BASE / 'road-rules/reference-decisions.json')['decisions']
    one, supplements = read_references(args.book1, 1, decisions)
    two, _ = read_references(args.book2, 2, decisions)
    references = one + two
    sources = [dict(id=f'book-{n}', name=Path(file).name, sha256=digest(file)) for n, file in enumerate([args.book1, args.book2], 1)]
    legal_articles, items = {}, []
    for rule in rules:
        original_title = rule.get('originalTitle', rule['title'])
        correction = CORRECTIONS.get(rule['id'])
        if correction:
            rule['originalTitle'], rule['title'] = original_title, correction[0]
        national = '《' in rule['reference']
        key = 'regulation' if '条例' in rule['reference'] else 'law'
        article = re.search(r'第(.+?)条', rule['reference']) if national else None
        article_key = key + ':' + str(chinese_number(article[1])) if article else ''
        if article:
            statute = laws[key]
            body = statute['articles'][article[1]]
            body = re.split(r'第[一二三四五六七八九十百]+[章节]', body)[0].strip()
            body = re.sub(r'(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])', '', body)
            legal_articles[article_key] = dict(id=article_key, title=statute['title'],
                version=statute['version'], article='第' + article[1] + '条', text=body,
                url=statute['url'], downloadUrl=statute.get('downloadUrl'), retrieved=str(date.today()))
        ranked = {}
        for source in ['book-1', 'book-2']:
            scored = sorted([(rank(rule, r, article_key), r['key']) for r in references if r['source'] == source], reverse=True)
            # Related reference is evidence of a specification, never proof that the runnable package implements it.
            ranked[source] = [dict(key=k, score=s, relation='相关参考，非等同用例，条件须复核') for s, k in scored[:3] if s > .14]
        subject = 'motor' if national else 'delivery'
        rule['ruleSubject'] = subject
        rule['subcategory'] = subcategory(rule)
        requirements = [rule['category'], subcategory(rule), rule['title']]
        missing = ['现有轨迹为预编排行为；尚未验证被测系统的法规符合性。',
            '参考表的设施、天气、时序和阈值需要逐条与执行文件核对；相关参考不表示已全部实现。']
        if not national:
                missing.insert(0, '无人配送车试点规则的城市、发布机构与版本待确认；不作为全国规则。')
        if rule['id'] in {'RR-005', 'RR-006'}:
            missing.append('条文包含管理机关的权限规定，具体车辆响应与管制输入是测试设计推导，不能写成条文直接规定的定量阈值。')
        item = dict(id=rule['id'], title=rule['title'], originalTitle=original_title,
            subject=subject, category=rule['category'], subcategory=subcategory(rule),
            outlineReference=rule['reference'], lawIds=[article_key] if article else [],
            legalStatus='article-linked' if article else 'jurisdiction-pending',
            clauseHint=CLAUSE_HINTS.get(int(rule['id'][3:]), '条文对应通行要求；完整适用条件见原文' if article else '试点条款待核定'),
            matchStatus='reference-only', requiredTags=requirements, references=ranked,
            correction=correction[1] if correction else '', confirmationItems=missing)
        entry = next(e for e in index['entries'] if e['ruleItemId'] == rule['id'])
        item['packageAudit'] = audit_package(rule, entry)
        scope_decisions = [d['displayText'] for d in decisions if rule['id'] in d.get('items', [])]
        if scope_decisions:
            item['scopeDecision'] = '；'.join(scope_decisions)
        review = item['packageAudit']['executionReview']
        if review:
            item['confirmationItems'] = ['仅验收所选参考子情况，不代表复合条文的全部情况或被测系统通过。'] + review['limitations'] + review['assumptions'] + review.get('pendingConfirmations', [])
            if not national:
                item['confirmationItems'].insert(0, '无人配送车试点适用城市、发布机构与版本待确认。')
        items.append(item)
        entry.update(title=rule['title'], ruleSubject=subject, ruleSubcategory=item['subcategory'],
            ruleEvidence='road-rules/' + rule['id'] + '/evidence.json', requiredTags=requirements,
            legalStatus=item['legalStatus'], sourceDescription=rule['reference'],
            semanticFindings=len(item['packageAudit']['findings']))
        if not review:
            entry['description'] = rule['title'] + '。' + ('机动车通行要求' if national else '无人配送车试点要求（适用范围待确认）') + '；使用' + entry['mapMatch']['sourceName'] + '的预编排参考轨迹。'
        entry['tags'] = list(dict.fromkeys(entry['tags'] + [item['subcategory'], '机动车' if national else '无人配送车', rule['id']]))
        if args.apply:
            folder = BASE / 'road-rules' / rule['id']
            save_json(folder / 'evidence.json', item)
            spec = load_json(folder / 'specification.json')
            spec.update(title=rule['title'], originalTitle=original_title, ruleSubject=subject,
                subcategory=item['subcategory'], evidenceFile='evidence.json', requiredTags=requirements,
                expectedBehavior=rule['title'])
            save_json(folder / 'specification.json', spec)
            original_spec = next(s for s in specifications if s['id'] == rule['id'])
            for field_name in ['title', 'originalTitle', 'ruleSubject', 'subcategory', 'requiredTags', 'expectedBehavior']:
                original_spec[field_name] = spec[field_name]
    catalogue = dict(version=1, sources=sources, articles=list(legal_articles.values()),
        references=references, supplements=supplements, decisions=decisions,
        notice='参考资料中的历史测试结果未作为本平台实测结果导入。阈值和步骤是参考设计要求，不能替代法规原文。')
    save_json(output / 'reference-catalogue.json', catalogue)
    save_json(output / 'rule-evidence.json', items)
    if args.apply:
        save_json(BASE / 'road-rules/reference-catalogue.json', catalogue)
        save_json(BASE / 'road-rules/index.json', index)
        save_json(BASE / 'road-rules-outline.json', rules)
        save_json(BASE / 'road-rules/specifications.json', specifications)
    export_review(output, items, catalogue, index)
    print(json.dumps(dict(items=len(items), national=sum(bool(i['lawIds']) for i in items),
        pendingJurisdiction=sum(not i['lawIds'] for i in items), references=len(references),
        supplementalReferences=len(supplements), legalArticles=len(legal_articles)), ensure_ascii=False))


def export_review(output, items, catalogue, index):
    workbook = openpyxl.Workbook(); sheet = workbook.active; sheet.title = '111项对照'
    sheet.append(['测试项', '场景名称', '原名称', '对象大类', '业务大类', '子类', '法规对应', '法条关联状态',
        '已选内置地图', '原生执行', '模板语义验收', '中国汽研参考位置', 'X6参考位置', '修订理由', '待确认事项', '条款定位', '用户确认/处理意见'])
    for item in items:
        entry = next(e for e in index['entries'] if e['ruleItemId'] == item['id'])
        sheet.append([item['id'], item['title'], item['originalTitle'], '机动车' if item['subject'] == 'motor' else '无人配送车',
            item['category'], item['subcategory'], item['outlineReference'],
            '条号与官方原文已关联' if item['lawIds'] else '试点城市、版本待确认',
            entry['mapMatch']['sourceName'], '自然结束（参考轨迹）', '所选参考子情况执行与可视化通过' if item['packageAudit']['acceptance'] == 'selected-case-validated' else '执行与回放通过，测试口径待确认' if item['packageAudit']['acceptance'] == 'native-visual-validated-pending-semantics' else '待设施/行为语义验收',
            '\n'.join(r['key'] for r in item['references']['book-1']), '\n'.join(r['key'] for r in item['references']['book-2']),
            item['correction'], '\n'.join(item['confirmationItems']), item['clauseHint'], ''])
    rows = workbook.create_sheet('参考场景逐行索引')
    rows.append(['索引', '来源', '工作表', '行', '原场景ID', '名称', '描述', '步骤', '参考判定', '关联测试项（仅参考）'])
    for r in catalogue['references']:
        links = [i['id'] for i in items if any(m['key'] == r['key'] for a in i['references'].values() for m in a)]
        rows.append([r['key'], r['source'], r['sheet'], r['row'], r['sourceId'], r['title'], r['description'], r['steps'], r['criteria'], '、'.join(links) or '未映射；保留原记录'])
    law_sheet = workbook.create_sheet('官方条文')
    law_sheet.append(['ID', '法规', '版本日期', '条号', '原文', '官方地址'])
    for article in catalogue['articles']:
        law_sheet.append([article['id'], article['title'], article['version'], article['article'], article['text'], article['url']])
    gaps = workbook.create_sheet('执行文件具体缺口')
    gaps.append(['测试项', '场景', '缺口编码', '文件对照发现', '处理状态'])
    for item in items:
        for finding in item['packageAudit']['findings']:
            gaps.append([item['id'], item['title'], finding['code'], finding['message'], '保持草稿，不能作为符合性验收通过'])
    repaired = workbook.create_sheet('修复子情况验收')
    repaired.append(['测试项', '所选参考子情况', '验收状态', '原生检查', '实现边界', '工程假设', '真实接口未验证', '阈值待确认'])
    for item in items:
        review = item['packageAudit']['executionReview']
        if review:
            repaired.append([item['id'], review['selectedCase'], review['acceptance'], json.dumps(review['native']['checks'], ensure_ascii=False), '\n'.join(review['limitations']), '\n'.join(review['assumptions']), str(review['interfaceUnverified']), str(review['thresholdPending'])])
    pending = workbook.create_sheet('需用户确认')
    pending.append(['涉及项', '已知依据', '待确认问题', '确认意见'])
    pending.append(['RR-105～RR-111', '原大纲列为无人快递车试点细则；附件未明确适用城市与正式文件版本。',
        '用户确认暂标适用范围待确认；不作全国性规则解释。', '暂保留待确认（2026-11-12）'])
    for item in items:
        review = item['packageAudit']['executionReview']
        if review:
            for message in review.get('pendingConfirmations', []):
                pending.append([item['id'], item['outlineReference'], message, '语义验收待确认' if review.get('semanticPending') else '保留工程示例与待确认边界'])
    clarified = workbook.create_sheet('已确认解释')
    clarified.append(['来源行', '原描述', '用户确认解释', '确认记录'])
    for reference in catalogue['references']:
        if reference.get('sourceWarning'):
            pending.append([reference['key'], reference['description'], reference['sourceWarning'], ''])
        if reference.get('sourceClarification'):
            clarified.append([reference['key'], reference['description'], reference['sourceClarification'], reference['decisionId']])
    source_sheet = workbook.create_sheet('边界说明')
    for row in [['项', '说明'], ['本轮验收层', '分类、条号原文关联、文件一致性与原生回放。法条关联不等于场景语义或车辆符合性通过。'],
        ['参考匹配', '按条号及主题检索相关参考，候选不是等同用例；保留未映射原行，不自动移植测试阈值。'],
        ['历史结果', catalogue['notice']], ['无人配送车', '待用户确认试点城市与文件版本；国家机动车规则不自动移植至无人配送车。'],
        ['原文件', '两个用户工作簿未修改；两批修复均保留原模板副本，原始自定义模板未修改。']]:
        source_sheet.append(row)
    for sheet in workbook:
        sheet.freeze_panes = 'A2'; sheet.auto_filter.ref = sheet.dimensions
        for c in sheet[1]:
            c.font = Font(color='FFFFFF', bold=True); c.fill = PatternFill('solid', fgColor='173F54')
        for column in sheet.columns:
            sheet.column_dimensions[column[0].column_letter].width = 32
        for row in sheet.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = Alignment(vertical='top', wrap_text=True)
    workbook.save(output / 'road-rule-reference-review.xlsx')


if __name__ == '__main__':
    main()
