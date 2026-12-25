#!/usr/bin/env python3
"""Check an AI 拆开看 storyboard, then export a draft timeline and voice rows. Python 3, standard library."""
import argparse
import json
from pathlib import Path
import re
import sys

FPS = 30
ROLES = ['hook', 'guess', 'reveal', 'explain', 'turn', 'replay']
REQUIRED = ['hook', 'guess', 'reveal', 'turn', 'replay']
VAGUE = re.compile(r'^(展示|呈现|说明|介绍|体现|表现|讲解|出现)')
NUMBER = re.compile(r'\d|[一二三四五六七八九十两几]+[百千万亿]|百分之|倍')


def filled(value):
    return isinstance(value, str) and bool(value.strip())


def spoken(text):
    # Latin words and numbers count as one unit each, Han characters one by one.
    return len(re.findall(r'[\u4e00-\u9fff]|[A-Za-z]+|\d+', text))


def check(d, final=False):
    errors, warnings = [], []
    for key, label in [('title', '标题'), ('question', '生活问题'), ('rule', '一句话规则'), ('prop', '教具')]:
        if not filled(d.get(key)):
            errors.append(f'缺少 {key}（{label}）')
    beats = d.get('beats')
    if not isinstance(beats, list) or len(beats) < 5 or not all(isinstance(b, dict) for b in beats):
        errors.append('beats 至少需要五拍')
        return errors, warnings
    if len(d.get('terms', [])) > 3:
        warnings.append(f'术语有 {len(d["terms"])} 个，一期最多三个')

    facts = {}
    for f in d.get('facts', []):
        if not (filled(f.get('id')) and filled(f.get('claim')) and filled(f.get('source'))):
            errors.append(f'事实 {f.get("id", "?")} 需要 id、claim 和 source')
        if f.get('status') not in ('verified', 'pending'):
            errors.append(f'事实 {f.get("id", "?")} 的 status 只能是 verified 或 pending')
        elif f['status'] == 'pending':
            (errors if final else warnings).append(f'事实 {f.get("id")} 还没核实：{f.get("claim")}')
        facts[f.get('id')] = f

    prev, cuts, prop = 0, 0, d.get('prop') or ''
    for i, b in enumerate(beats, 1):
        at, a, z = f'第 {i} 拍', b.get('start'), b.get('end')
        if type(a) is not int or type(z) is not int or a != prev or z <= a:
            errors.append(f'{at}的 start 和 end 要首尾相连，应从第 {prev} 帧开始')
            seconds = 0
        else:
            seconds = (z - a) / FPS
        prev = z if type(z) is int else prev
        if b.get('role') not in ROLES:
            errors.append(f'{at}的 role 应为 {"、".join(ROLES)} 之一')
        if b.get('ground') not in ('light', 'dark'):
            errors.append(f'{at}的 ground 应为 light 或 dark')
        if not isinstance(b.get('line'), str):
            errors.append(f'{at}缺少 line，不说话就留空字符串')
        for key, label in [('action', '动作'), ('result', '观众看见的变化')]:
            if not filled(b.get(key)):
                errors.append(f'{at}缺少 {key}（{label}）')
        if filled(b.get('action')) and VAGUE.match(b['action'].strip()):
            warnings.append(f'{at}的动作太笼统：「{b["action"]}」。写清谁对什么做了什么')
        if not isinstance(b.get('objects'), list) or not b['objects']:
            errors.append(f'{at}缺少 objects')
        if not filled(b.get('sound')):
            warnings.append(f'{at}没有写 sound，静音也请注明')
        if i < len(beats) and not filled(b.get('gives')):
            errors.append(f'{at}没有写 gives，下一拍无从连起')
        if i > 1:
            if filled(b.get('cut')):
                cuts += 1
            elif b.get('takes') != beats[i - 2].get('gives'):
                errors.append(f'{at}拿到的是「{b.get("takes")}」，上一拍传出的是「{beats[i - 2].get("gives")}」。改成一致，或用 cut 说明硬切理由')
        for ref in b.get('facts', []):
            if ref not in facts:
                errors.append(f'{at}引用了不存在的事实 {ref}')
        line = b.get('line') or ''
        if NUMBER.search(line) and not b.get('facts'):
            warnings.append(f'{at}的台词有数字，请在 facts 写明出处：「{line}」')
        if seconds and spoken(line) / seconds > 5.6:
            warnings.append(f'{at}每秒 {spoken(line) / seconds:.1f} 字，偏快')
        if seconds > 13:
            warnings.append(f'{at}长 {seconds:.1f} 秒只有一个动作，考虑拆成两拍')

    if d.get('frames') != prev:
        errors.append(f'frames 为 {d.get("frames")}，最后一拍结束在 {prev}')
    if cuts > 2:
        errors.append(f'硬切 {cuts} 次，一期最多两次')
    roles = [b.get('role') for b in beats]
    for r in REQUIRED:
        if r not in roles:
            errors.append(f'缺少 {r} 拍')
    if roles[0] != 'hook':
        errors.append('第一拍应为 hook')
    if roles[-1] != 'replay':
        errors.append('最后一拍应为 replay')
    if 'guess' in roles and 'reveal' in roles and roles.index('guess') > roles.index('reveal'):
        errors.append('guess 要在 reveal 之前')
    if type(beats[0].get('end')) is int and beats[0]['end'] > 7 * FPS:
        warnings.append('开场超过 7 秒')
    used = [prop in (b.get('objects') or []) for b in beats]
    if prop and not (used[0] and used[-1]):
        errors.append(f'教具「{prop}」要在第一拍和最后一拍的 objects 里')
    if prop and sum(used) < len(beats) * .6:
        warnings.append(f'教具只出现在 {sum(used)}/{len(beats)} 拍，不足六成')
    swaps = sum(x.get('ground') != y.get('ground') for x, y in zip(beats, beats[1:]))
    if swaps > 4:
        warnings.append(f'底色切换 {swaps} 次，含义会变乱')
    ending = d.get('ending')
    if ending is not None and not (isinstance(ending, dict) and type(ending.get('start')) is int and 0 < ending['start'] < prev):
        errors.append('ending.start 应为片内的帧号')
    return errors, warnings


def split_line(line, limit=19):
    # One caption per clause. 944 px holds about 19 Han characters at 49 px.
    out = []
    for part in re.findall(r'[^，。？！；：]+[，。？！；：]?', line.strip()):
        part = part.strip()
        while spoken(part) > limit:
            out.append(part[:limit])
            part = part[limit:]
        if part:
            out.append(part)
    return [re.sub(r'[，。；：]$', '', s) for s in out]


def timeline(d):
    subs, grounds = [], []
    for b in d['beats']:
        if not grounds or grounds[-1]['tone'] != b['ground']:
            grounds.append({'start': b['start'], 'tone': b['ground']})
        parts = split_line(b['line'])
        if not parts:
            continue
        # Estimate 4.6 units per second and leave the rest of the beat silent.
        total = sum(spoken(p) for p in parts) or 1
        room = b['end'] - b['start'] - 6
        length = min(room, max(len(parts) * 18, round(total / 4.6 * FPS)))
        at = b['start'] + 3
        for j, p in enumerate(parts):
            end = b['start'] + 3 + round(length * sum(spoken(x) for x in parts[:j + 1]) / total)
            subs.append({'start': at, 'end': end, 'text': p})
            at = end
    out = {'title': d['title'], 'frames': d['frames'], 'subs': subs, 'grounds': grounds}
    if d.get('ending'):
        out['ending'] = d['ending']
    return out


def rows(d, subs):
    out = []
    for b in d['beats']:
        mine = [s for s in subs if b['start'] <= s['start'] < b['end']]
        if mine:
            out.append([round(mine[0]['start'] / FPS, 2), round(mine[-1]['end'] / FPS, 2), b['line'].strip()])
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('storyboard', type=Path)
    p.add_argument('--final', action='store_true', help='开画前使用，未核实的事实会报错')
    p.add_argument('--timeline', type=Path, help='导出帧时间线初稿，路径须不存在')
    p.add_argument('--rows', type=Path, help='导出配音用的秒级台词表，路径须不存在')
    args = p.parse_args()
    d = json.loads(args.storyboard.read_text(encoding='utf-8-sig'))
    errors, warnings = check(d, args.final)
    for w in warnings:
        print('提醒 ', w)
    for e in errors:
        print('错误 ', e)
    if errors:
        sys.exit(f'{len(errors)} 处需要修改。')
    beats = d['beats']
    words = sum(spoken(b['line']) for b in beats)
    print(f'通过。{len(beats)} 拍，{d["frames"] / FPS:.0f} 秒，{words} 字。')
    draft = timeline(d)
    if d.get('ending') and draft['subs'] and draft['subs'][-1]['end'] > d['ending']['start']:
        sys.exit(f'错误  片尾标识第 {d["ending"]["start"]} 帧出现，最后一条字幕预计到第 {draft["subs"][-1]["end"]} 帧。推迟 ending.start，或缩短最后一句台词。')
    for path, data in [(args.timeline, draft), (args.rows, rows(d, draft['subs']))]:
        if path:
            with path.open('x', encoding='utf8') as f:
                f.write(json.dumps(data, ensure_ascii=False, indent=1) + '\n')
            print('已导出', path)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError) as err:
        sys.exit(str(err))
