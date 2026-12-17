#!/usr/bin/env python3
"""Kira kutipan HYB untuk satu bulan daripada Sheet "CRM HYB Salinan (baca sahaja)".

Formula sama dengan kira() dalam CRM HYB (gengngajiglobal/hyb-crm, app.js):
  kutipan tempat = yuran pelajar Aktif berstatus Dibayar (amaun sebenar dari lejar,
                   atau yuran tempat jika tiada rekod)
                 + tajaan diterima (rekod_bayaran ref_id = id penaja, bulan sama)
                 + yuran pendaftaran yang diterima dalam bulan kalendar itu (waktu Malaysia)
  jumlah kutipan = jumlah semua tempat.

Guna:
  python3 kutipan_hyb.py <fail.xlsx>                     # bulan dipantau dalam tetapan
  python3 kutipan_hyb.py <fail.xlsx> --bulan "Yuran Nov 2026"
  python3 kutipan_hyb.py <fail.xlsx> --bulan "Nov 2026" --json

Output tidak mengandungi nama atau telefon; hanya ID pelajar/tempat dan jumlah.
"""
import argparse
import json
import sys
from datetime import datetime, timedelta, timezone

try:
    import openpyxl
except ImportError:
    sys.exit("Perlu openpyxl: pip install openpyxl")

MYT = timezone(timedelta(hours=8))
BLN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"]
JALAN = ("Kelas berjalan", "Berisiko")
BULAN_DAFTAR = "Yuran pendaftaran"
STATUS = {"Dibayar": "dibayar", "Belum bayar": "belum", "Tertunggak": "tertunggak",
          "Ditaja": "ditaja", "Dikecualikan": "kecuali"}


def num(x):
    try:
        return float(str(x).replace("RM", "").replace(",", "").strip())
    except (TypeError, ValueError):
        return 0.0


def baca(wb, nama):
    """Pulangkan senarai dict untuk satu tab (baris 1 = header)."""
    ws = wb[nama]
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return []
    h = [str(c).strip() if c is not None else "" for c in rows[0]]
    out = []
    for r in rows[1:]:
        if r is None or all(c in (None, "") for c in r):
            continue
        out.append({h[i]: ("" if v is None else v) for i, v in enumerate(r) if i < len(h) and h[i]})
    return out


def masa(x):
    """Tukar nilai masa (teks ISO atau datetime) ke datetime waktu Malaysia."""
    if isinstance(x, datetime):
        d = x
    else:
        s = str(x).strip()
        if not s:
            return None
        s = s.replace("Z", "+00:00")
        # pecahan saat yang panjang (contoh .351713) diterima oleh fromisoformat Python 3.11+
        try:
            d = datetime.fromisoformat(s)
        except ValueError:
            try:
                d = datetime.fromisoformat(s[:19])
            except ValueError:
                return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(MYT)


def normal_bulan(b):
    b = b.strip()
    if not b.lower().startswith("yuran"):
        b = "Yuran " + b
    parts = b.split()
    if len(parts) == 3:
        m = parts[1][:3].capitalize()
        alias = {"Mar": "Mac", "May": "Mei", "Aug": "Ogo", "Oct": "Okt", "Dec": "Dis", "Ogs": "Ogo"}
        m = alias.get(m, m)
        b = "Yuran %s %s" % (m, parts[2])
    return b


def bulan_kalendar(b):
    p = b.split()
    try:
        return int(p[2]), BLN.index(p[1]) + 1
    except (IndexError, ValueError):
        return None


def kira(path, bulan=None):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    info = {}
    if "Info" in wb.sheetnames:
        for r in wb["Info"].iter_rows(values_only=True):
            if r and r[0]:
                info[str(r[0])] = r[1] if len(r) > 1 else ""
    tet = (baca(wb, "tetapan") or [{}])[0]
    b = normal_bulan(bulan) if bulan else str(tet.get("bulan_dipantau") or "")
    if not b:
        sys.exit("Bulan tidak diberi dan tetapan.bulan_dipantau kosong")
    yuran_std = num(tet.get("yuran_standard"))

    tempat = {str(t["id"]): t for t in baca(wb, "tempat") if t.get("id")}
    pelajar = baca(wb, "pelajar")

    # Status yuran setiap pelajar untuk bulan b (ambil rekod paling baru jika berganda)
    st_yuran = {}
    for y in baca(wb, "yuran"):
        if str(y.get("bulan")) != b:
            continue
        pid = str(y.get("pelajar_id"))
        d = masa(y.get("dikemas")) or datetime.min.replace(tzinfo=MYT)
        if pid not in st_yuran or d >= st_yuran[pid][0]:
            st_yuran[pid] = (d, str(y.get("status")))
    st_yuran = {k: v[1] for k, v in st_yuran.items()}

    # Lejar: sama seperti crm_data (buang 'Baki awal' dan amaun 0), susun ikut masa, id
    lejar = []
    for r in baca(wb, "rekod_bayaran"):
        a = num(r.get("amaun"))
        if a == 0 or str(r.get("sumber")) == "Baki awal":
            continue
        lejar.append({"id": num(r.get("id")), "masa": masa(r.get("masa")), "ref": str(r.get("ref_id")),
                      "bulan": str(r.get("bulan")), "amaun": a, "tempat": str(r.get("tempat_id"))})
    lejar.sort(key=lambda x: (x["masa"] or datetime.min.replace(tzinfo=MYT), x["id"]))

    # amaunBayar: kiraan bersih +1/-1, amaun positif terakhir
    net, amt = {}, {}
    for x in lejar:
        k = x["ref"] + "|" + x["bulan"]
        net[k] = net.get(k, 0) + (1 if x["amaun"] > 0 else -1)
        if x["amaun"] > 0:
            amt[k] = x["amaun"]
    amaun_bayar = {k: v for k, v in amt.items() if net.get(k, 0) > 0}

    per = {tid: {"aktif": 0, "dibayar": 0, "belum": 0, "tertunggak": 0, "ditaja": 0, "kecuali": 0,
                 "kosong": 0, "wang": 0.0, "yuran": num(t.get("yuran")) or yuran_std}
           for tid, t in tempat.items()}
    tot = {"aktif": 0, "dibayar": 0, "belum": 0, "tertunggak": 0, "ditaja": 0, "kecuali": 0, "kosong": 0,
           "tanpa_tempat": 0}
    belum_senarai = []
    for p in pelajar:
        if str(p.get("status")) != "Aktif":
            continue
        pid, tid = str(p.get("id")), str(p.get("tempat_id"))
        k = STATUS.get(st_yuran.get(pid, ""), "kosong")
        tot["aktif"] += 1
        tot[k] += 1
        if tid in per:
            per[tid]["aktif"] += 1
            per[tid][k] += 1
            if k == "dibayar":
                per[tid]["wang"] += amaun_bayar.get(pid + "|" + b) or per[tid]["yuran"]
            if k in ("belum", "tertunggak", "kosong"):
                belum_senarai.append({"pelajar": pid, "tempat": tid, "status": st_yuran.get(pid, "(kosong)")})
        else:
            tot["tanpa_tempat"] += 1

    # Tajaan diterima
    penaja = {str(pj["id"]): str(pj.get("tempat_id")) for pj in baca(wb, "penaja") if pj.get("id")}
    tj = {}
    for sid, tid in penaja.items():
        rm = sum(x["amaun"] for x in lejar if x["ref"] == sid and x["bulan"] == b)
        if rm > 0:
            tj[tid] = tj.get(tid, 0) + rm

    # Yuran pendaftaran diterima dalam bulan kalendar (waktu Malaysia)
    td = {}
    yk = bulan_kalendar(b)
    if yk:
        for x in lejar:
            if x["bulan"] == BULAN_DAFTAR and x["masa"] and (x["masa"].year, x["masa"].month) == yk:
                td[x["tempat"]] = td.get(x["tempat"], 0) + x["amaun"]

    baris = []
    for tid, t in tempat.items():
        r = per[tid]
        kut = r["wang"] + tj.get(tid, 0) + td.get(tid, 0)
        if not (r["aktif"] or kut):
            continue
        baris.append({"tempat": tid, "nama": str(t.get("nama") or ""), "status": str(t.get("status") or ""),
                      "aktif": r["aktif"], "dibayar": r["dibayar"], "belum": r["belum"],
                      "tertunggak": r["tertunggak"], "ditaja": r["ditaja"], "kecuali": r["kecuali"],
                      "kosong": r["kosong"], "yuran_rm": r["wang"], "tajaan_rm": tj.get(tid, 0),
                      "daftar_rm": td.get(tid, 0), "kutipan_rm": kut})
    baris.sort(key=lambda x: x["tempat"])
    j = lambda f: sum(x[f] for x in baris)
    sasaran = num(tet.get("target"))
    return {
        "bulan": b,
        "data_setakat": str(info.get("Backup terakhir", "")),
        "kutipan_rm": j("kutipan_rm"),
        "yuran_rm": j("yuran_rm"),
        "tajaan_rm": j("tajaan_rm"),
        "daftar_rm": j("daftar_rm"),
        "sasaran_rm": sasaran,
        "peratus_sasaran": round(100 * j("kutipan_rm") / sasaran, 1) if sasaran else None,
        "pelajar": tot,
        "perlu_bayar": tot["aktif"] - tot["ditaja"] - tot["kecuali"],
        "tempat": baris,
        "belum_bayar": belum_senarai,
    }


def rm(x):
    return "RM{:,.0f}".format(x)


def cetak(h):
    p = h["pelajar"]
    print("Kutipan HYB %s (data setakat %s)" % (h["bulan"], h["data_setakat"] or "tidak diketahui"))
    print("Jumlah kutipan: %s" % rm(h["kutipan_rm"]))
    print("  yuran bulanan %s | tajaan %s | pendaftaran %s" % (rm(h["yuran_rm"]), rm(h["tajaan_rm"]), rm(h["daftar_rm"])))
    if h["sasaran_rm"]:
        print("  sasaran %s (%s%%)" % (rm(h["sasaran_rm"]), h["peratus_sasaran"]))
    print("Pelajar aktif %d: dibayar %d, belum bayar %d, tertunggak %d, tiada status %d, ditaja %d, dikecualikan %d"
          % (p["aktif"], p["dibayar"], p["belum"], p["tertunggak"], p["kosong"], p["ditaja"], p["kecuali"]))
    print("Perlu bayar sendiri: %d, sudah bayar %d (%.0f%%)" % (
        h["perlu_bayar"], p["dibayar"], 100 * p["dibayar"] / h["perlu_bayar"] if h["perlu_bayar"] else 0))
    if p["tanpa_tempat"]:
        print("Amaran: %d pelajar aktif tanpa tempat sah (tidak dikira)" % p["tanpa_tempat"])
    print()
    print("%-8s %-28s %5s %5s %5s %9s %9s %9s %9s" % ("Tempat", "Nama", "Aktif", "Bayar", "Belum", "Yuran", "Tajaan", "Daftar", "Kutipan"))
    for r in h["tempat"]:
        print("%-8s %-28s %5d %5d %5d %9s %9s %9s %9s" % (
            r["tempat"], r["nama"][:28], r["aktif"], r["dibayar"], r["belum"] + r["tertunggak"] + r["kosong"],
            rm(r["yuran_rm"]), rm(r["tajaan_rm"]), rm(r["daftar_rm"]), rm(r["kutipan_rm"])))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--bulan", help='contoh "Yuran Nov 2026" atau "Nov 2026"')
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    hasil = kira(a.xlsx, a.bulan)
    if a.json:
        print(json.dumps(hasil, ensure_ascii=False, indent=1, default=str))
    else:
        cetak(hasil)
