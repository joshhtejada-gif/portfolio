"""Brings a folder of videos into the site.

    python3 -I scripts/import_videos.py <folder with your videos> [--copy] [--dry-run]

For every video in the folder (subfolders too), in name order:
  * the title is the file name exactly as you named it (minus the extension)
  * the file moves to media/raw/<id>.<ext> (or is copied, with --copy)
  * scripts/frames.swift picks a freeze frame from inside it -> media/posters/<id>.jpg (the CD cover)
  * a web copy (H.264 .mp4, 1080p, plays in every browser) is made -> media/video/<id>.mp4, which the site plays
  * a 6 s muted preview loop around the cover moment -> media/previews/<id>.mp4 (the lookbook's little screens)
  * two more stills from other parts of the video -> media/frames/<id>-1.jpg, -2.jpg (the lookbook's bonus frames)
  * duration, aspect and orientation are read from the file
Then src/content/videos.json is rewritten with one entry per video. The bonus `frames` list is kept.
Running it again on the same folder keeps the cluster, featured and any text you added by hand.
"""
import json
import math
import os
import re
import shutil
import subprocess
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIDEO_EXT = {'.mp4', '.mov', '.m4v', '.qt'}          # what AVFoundation (and so Safari/Chrome on a Mac) can open
SKIPPED_EXT = {'.mkv', '.webm', '.avi', '.mts', '.m2ts', '.mxf', '.wmv', '.flv'}
KNOWN = [('4:3', 4 / 3), ('16:9', 16 / 9), ('9:16', 9 / 16), ('3:2', 3 / 2), ('2:3', 2 / 3), ('1:1', 1),
         ('4:5', 4 / 5), ('5:4', 5 / 4), ('3:4', 3 / 4), ('1.85:1', 1.85), ('2:1', 2), ('2.39:1', 2.39)]


def natural_key(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r'(\d+)', s)]


def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()
    return s or 'video'


def aspect_of(w, h):
    r = w / h
    name, val = min(KNOWN, key=lambda kv: abs(math.log(kv[1] / r)))
    if abs(math.log(val / r)) < 0.02:
        return name
    return f'{r:.2f}:1' if r >= 1 else f'1:{1 / r:.2f}'


def runtime(sec):
    sec = int(round(sec))
    return f'{sec // 3600}:{sec // 60 % 60:02d}:{sec % 60:02d}' if sec >= 3600 else f'{sec // 60}:{sec % 60:02d}'


def guess_cluster(title):
    t = title.lower()
    if re.search(r'\btests?\b|\bbroll\b|b-roll|\bdraft\b', t):
        return 'tests'
    if re.search(r'\bad\b|\bads\b|brand|commercial|promo|spec', t):
        return 'brand work'
    return 'personal projects'


def swift_tool(name):
    src = os.path.join(ROOT, 'scripts', name + '.swift')
    out = os.path.join(ROOT, 'scripts', '.bin', name)
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        os.makedirs(os.path.dirname(out), exist_ok=True)
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    copy, dry = '--copy' in sys.argv, '--dry-run' in sys.argv
    if len(args) != 1 or not os.path.isdir(args[0]):
        sys.exit(__doc__)
    folder = os.path.abspath(args[0])

    found, skipped = [], []
    for dirpath, dirnames, files in os.walk(folder):
        dirnames[:] = [d for d in dirnames if not d.startswith('.') and d != '__MACOSX']
        for f in files:
            if f.startswith('.'):
                continue
            ext = os.path.splitext(f)[1].lower()
            if ext in VIDEO_EXT:
                found.append(os.path.join(dirpath, f))
            elif ext in SKIPPED_EXT:
                skipped.append(os.path.join(dirpath, f))
    found.sort(key=lambda p: natural_key(os.path.relpath(p, folder)))
    if not found:
        sys.exit(f'No .mp4/.mov/.m4v videos in {folder}')

    vj_path = os.path.join(ROOT, 'src', 'content', 'videos.json')
    vj = json.load(open(vj_path))
    old = {v.get('title'): v for v in vj.get('videos', []) if not v.get('placeholder')}
    by_src = {v.get('src'): v for v in vj.get('videos', []) if not v.get('placeholder')}
    by_src.update({v['_file']['raw']: v for v in vj.get('videos', []) if v.get('_file', {}).get('raw')})

    raw_dir, poster_dir = os.path.join(ROOT, 'media', 'raw'), os.path.join(ROOT, 'media', 'posters')
    os.makedirs(raw_dir, exist_ok=True)
    web_dir = os.path.join(ROOT, 'media', 'video')
    prev_dir, still_dir = os.path.join(ROOT, 'media', 'previews'), os.path.join(ROOT, 'media', 'frames')
    stills = []
    for d in (poster_dir, web_dir, prev_dir, still_dir):
        os.makedirs(d, exist_ok=True)
    tool, webcopy = (None, None) if dry else (swift_tool('frames'), swift_tool('webcopy'))

    videos, used = [], set()
    for i, path in enumerate(found):
        name = os.path.basename(path)
        title, ext = os.path.splitext(name)
        title = unicodedata.normalize('NFC', title).strip()
        prev = by_src.get(os.path.relpath(path, ROOT)) or old.get(title, {})
        title = prev.get('title', title)
        vid = prev.get('id') or slug(title)
        base, n = vid, 2
        while vid in used:
            vid, n = f'{base}-{n}', n + 1
        used.add(vid)
        raw = os.path.join(raw_dir, vid + ext.lower())
        poster = os.path.join(poster_dir, vid + '.jpg')
        print(f'[{i + 1}/{len(found)}] {name}  ->  {vid}', flush=True)
        if dry:
            continue
        if os.path.abspath(path) != os.path.abspath(raw):
            if copy:
                shutil.copy2(path, raw)
            else:
                shutil.move(path, raw)
        cmd = [tool, raw, poster, '1280'] + ([str(prev['posterTime'])] if prev.get('posterPinned') else [])
        info = json.loads(subprocess.run(cmd, check=True, capture_output=True, text=True).stdout)
        w, h = info['width'], info['height']
        web = os.path.join(web_dir, vid + '.mp4')
        if not os.path.exists(web) or os.path.getmtime(web) < os.path.getmtime(raw):
            subprocess.run([webcopy, raw, web], check=True, capture_output=True)
        dur = info['duration']
        loop = os.path.join(prev_dir, vid + '.mp4')
        if not os.path.exists(loop) or os.path.getmtime(loop) < os.path.getmtime(raw):
            start = max(0.0, min(info['time'] - 2, dur - 6))
            subprocess.run([webcopy, raw, loop, '512', '0.16', f'--start={start:.2f}', f'--dur={min(6, dur):.2f}', '--mute'],
                           check=True, capture_output=True)
        # two extra stills from the thirds of the video that the cover didn't come from
        third = min(2, int((info['time'] / dur - 0.08) / (0.84 / 3))) if dur else 0
        bins = [b for k, b in enumerate([(0.08, 0.36), (0.36, 0.64), (0.64, 0.92)]) if k != third]
        for k, (a, b) in enumerate(bins, 1):
            out = os.path.join(still_dir, f'{vid}-{k}.jpg')
            si = json.loads(subprocess.run([tool, raw, out, '1280', 'auto', str(a), str(b)], check=True,
                                           capture_output=True, text=True).stdout)
            stills.append({'id': f'{vid}-{k}', 'title': title, 'aspect': aspect_of(si['frameWidth'], si['frameHeight']),
                           'image': os.path.relpath(out, ROOT), 'caption': f'still · {title}', 'video': vid, 'time': si['time']})
        entry = {
            'id': vid,
            'placeholder': False,
            'title': title,
            'type': prev.get('type', 'Other'),
            'cluster': prev.get('cluster', guess_cluster(title)),
            'year': prev.get('year', 2026),
            'runtime': runtime(info['duration']),
            'role': prev.get('role', ''),
            'gear': prev.get('gear', ''),
            'artistOrClient': prev.get('artistOrClient', ''),
            'description': prev.get('description', ''),
            'aspect': aspect_of(w, h),
            'orientation': 'vertical' if h > w else 'horizontal',
            'featured': prev.get('featured', i + 1 if i < 5 else None),
            'bside': prev.get('bside', False),
            'src': os.path.relpath(web, ROOT),
            'preview': os.path.relpath(loop, ROOT),
            'poster': os.path.relpath(poster, ROOT),
            'posterTime': info['time'],
            'discArt': prev.get('discArt', ''),
            '_file': {'name': prev.get('_file', {}).get('name', name), 'raw': os.path.relpath(raw, ROOT),
                      'size': f'{w}x{h}', 'fps': info['fps'], 'codec': info['codec'],
                      'mb': round(os.path.getsize(raw) / 1e6), 'webMb': round(os.path.getsize(web) / 1e6, 1)},
        }
        if entry['featured'] is None:
            del entry['featured']
        videos.append(entry)
        print(f'      {entry["runtime"]}  {w}x{h} ({entry["aspect"]})  {info["codec"]}  frame at {info["time"]}s', flush=True)

    if dry:
        return
    if os.path.abspath(folder) != os.path.abspath(raw_dir):
        # adding a new folder: keep every video already imported (in its order), new ones go after
        ids = {v['id'] for v in videos}
        kept_videos = [v for v in vj.get('videos', []) if not v.get('placeholder') and v.get('id') not in ids
                       and os.path.exists(os.path.join(ROOT, v.get('_file', {}).get('raw', '') or 'missing'))]
        stills = [f for f in vj.get('frames', []) if f.get('video') in {v['id'] for v in kept_videos}] + stills
        for v in videos:
            v.pop('featured', None) if any(k.get('featured') == v.get('featured') for k in kept_videos) else None
        videos = kept_videos + videos
    vj['videos'] = videos
    # bonus frames: keep any you added by hand, replace the placeholders and the stills made last time
    kept = [f for f in vj.get('frames', []) if not f.get('placeholder') and not f.get('video')]
    vj['frames'] = kept + stills
    vj['_framesHow'] = ('Stills for the lookbook. The import adds two per video (video = the film it comes from; clicking it '
                        'plays that film). Add your own as {"id", "image", "caption", "aspect"} and they stay.')
    vj['_how'] = ('One entry per video, made by scripts/import_videos.py from your files. title = the file name. '
                  'poster = a freeze frame picked from inside the video (posterTime = where, in seconds). '
                  'Edit cluster (personal projects / work for people / brand work / tests), featured (1-5) and the '
                  'optional text by hand; re-running the import keeps them. _file is info only.')
    with open(vj_path, 'w') as f:
        json.dump(vj, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print(f'\n{len(videos)} videos written to src/content/videos.json')
    if skipped:
        print('Skipped (a Mac browser can\'t open these, so they need converting first):')
        for p in skipped:
            print('   ', os.path.relpath(p, folder))


if __name__ == '__main__':
    main()
