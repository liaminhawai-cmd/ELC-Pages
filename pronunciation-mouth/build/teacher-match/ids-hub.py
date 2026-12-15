"""Teacher recording ids with the hub's symbols (the bank writes Aussie vowels its own way)."""
import json, sys
bank = json.load(open(sys.argv[1], encoding="utf-8"))
out_v, out_d = sys.argv[2], sys.argv[3]
tohub = {"iː": "iː", "ɪ": "ɪ", "e": "e", "æ": "æ", "ɜː": "ɜː", "ə": "ə", "ɐ": "ɐ", "ʉː": "ʉː", "ʊ": "ʊ",
         "ɔ": "ɔ", "oː": "ɔː", "ɔː": "ɔː", "aː": "aː", "ɐː": "aː"}
dips = {"æɪ": "eɪ", "ɑe": "aɪ", "oɪ": "ɔɪ", "əʉ": "əʉ", "æɔ": "aʊ"}
with open(out_v, "w", encoding="utf-8") as v, open(out_d, "w", encoding="utf-8") as d:
    for ph in bank["phonemes"]:
        au = (ph.get("ipa") or {}).get("au")
        if au in tohub:
            v.write("%s %s\n" % (ph["id"], tohub[au]))
        if au in dips:
            d.write("%s %s\n" % (ph["id"], dips[au]))
