#!/usr/bin/env python3
"""Kira hasil SuLoh sebulan daripada tab "Ringkasan" dalam Sheet RINGKASAN MAKLUMAT SULOH.

Cara guna:
  1. Ambil nilai dengan Google Sheets get_values, julat 'Ringkasan'!B1:K200
     (lajur B hingga K: laras, BULAN, TARIKH, GNG/SSG, NAMA SURAU, JUMLAH PESERTA,
     RESULT PESERTA LULUS, JUALAN (BUKU), JUALAN (RM), TAJAAN RM).
  2. Simpan respons JSON (yang ada kunci "values") ke fail, contoh /tmp/ringkasan.json.
  3. python3 hasil_suloh.py /tmp/ringkasan.json [--bulan Disember] [--json]

Susunan tab: bulan terbaru di atas. Nama bulan hanya ada pada baris pertama setiap
bulan; baris seterusnya kosong di lajur BULAN dan ikut bulan di atasnya. Skrip berhenti
bila nama bulan berulang (itu tahun sebelumnya), jadi hasilnya ialah 12 bulan terkini.
"""
import json
import re
import sys

BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos',
         'September', 'Oktober', 'November', 'Disember']
ALIAS = {'jan': 0, 'feb': 1, 'mac': 2, 'mar': 2, 'apr': 3, 'mei': 4, 'may': 4, 'jun': 5,
         'jul': 6, 'ogo': 7, 'aug': 7, 'sep': 8, 'okt': 9, 'oct': 9, 'nov': 10, 'dis': 11, 'dec': 11}


def bulan_idx(s):
    s = str(s or '').strip().lower()
    return ALIAS.get(s[:3]) if len(s) >= 3 else None


def nombor(s):
    """'1,440' -> 1440, '-' / '' / '?' -> 0, '170 + 90' -> 260."""
    s = str(s or '').replace(',', '')
    return sum(float(x) for x in re.findall(r'\d+(?:\.\d+)?', s))


def kira(values):
    sel = lambda r, i: r[i] if i < len(r) else ''
    out, semasa, dilihat = {}, None, set()
    for r in values[1:]:
        b = bulan_idx(sel(r, 1))
        if b is not None:
            if b in dilihat:
                break  # tahun sebelumnya
            dilihat.add(b)
            semasa = BULAN[b]
            out[semasa] = {'bengkel': 0, 'peserta': 0, 'lulus': 0, 'buku': 0, 'jualan': 0,
                           'tajaan': 0, 'gng': 0, 'ssg': 0, 'tanpa_jualan': []}
        nama = str(sel(r, 4)).strip()
        if not semasa or not nama:
            continue
        m = out[semasa]
        jualan = nombor(sel(r, 8))
        peserta = nombor(sel(r, 5))
        m['bengkel'] += 1 if peserta else 0  # baris jualan buku sahaja bukan bengkel
        m['peserta'] += peserta
        m['lulus'] += nombor(sel(r, 6))
        m['buku'] += nombor(sel(r, 7))
        m['jualan'] += jualan
        m['tajaan'] += nombor(sel(r, 9))
        jenis = str(sel(r, 3)).upper()
        if 'SSG' in jenis:
            m['ssg'] += jualan
        else:
            m['gng'] += jualan
        if not jualan:
            m['tanpa_jualan'].append(str(sel(r, 2)).strip() + ' ' + nama)
    for m in out.values():
        m['jumlah'] = m['jualan'] + m['tajaan']
        for k in ('peserta', 'lulus', 'buku', 'jualan', 'tajaan', 'gng', 'ssg', 'jumlah'):
            m[k] = int(m[k]) if float(m[k]).is_integer() else round(m[k], 2)
    return out


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 1
    data = json.load(open(argv[1], encoding='utf-8'))
    values = data.get('values', data) if isinstance(data, dict) else data
    hasil = kira(values)
    if '--bulan' in argv:
        b = bulan_idx(argv[argv.index('--bulan') + 1])
        hasil = {k: v for k, v in hasil.items() if b is not None and k == BULAN[b]}
    if '--json' in argv:
        print(json.dumps(hasil, ensure_ascii=False, indent=1))
        return 0
    for bln, m in hasil.items():
        print(f"{bln}: RM{m['jumlah']:,} (jualan buku RM{m['jualan']:,}: GNG RM{m['gng']:,}, SSG RM{m['ssg']:,}; "
              f"tajaan RM{m['tajaan']:,}) | {m['bengkel']} bengkel, {m['peserta']} peserta, "
              f"{m['lulus']} lulus, {m['buku']} buku"
              + (f" | tiada angka jualan: {len(m['tanpa_jualan'])}" if m['tanpa_jualan'] else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
