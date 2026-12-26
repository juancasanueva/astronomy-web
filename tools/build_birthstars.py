"""HYG extract -> src/data/near-stars.json, with readable names. Usage: python -I tools/build_birthstars.py <raw_json> <out_json>"""
import json
import sys

CON = dict(l.split(":") for l in """And:Andromeda,Andromedae|Ant:Antlia,Antliae|Aps:Apus,Apodis|Aqr:Aquarius,Aquarii|Aql:Aquila,Aquilae|Ara:Ara,Arae|Ari:Aries,Arietis|Aur:Auriga,Aurigae|Boo:Boötes,Boötis|Cae:Caelum,Caeli|Cam:Camelopardalis,Camelopardalis|Cnc:Cancer,Cancri|CVn:Canes Venatici,Canum Venaticorum|CMa:Canis Major,Canis Majoris|CMi:Canis Minor,Canis Minoris|Cap:Capricornus,Capricorni|Car:Carina,Carinae|Cas:Cassiopeia,Cassiopeiae|Cen:Centaurus,Centauri|Cep:Cepheus,Cephei|Cet:Cetus,Ceti|Cha:Chamaeleon,Chamaeleontis|Cir:Circinus,Circini|Col:Columba,Columbae|Com:Coma Berenices,Comae Berenices|CrA:Corona Australis,Coronae Australis|CrB:Corona Borealis,Coronae Borealis|Crv:Corvus,Corvi|Crt:Crater,Crateris|Cru:Crux,Crucis|Cyg:Cygnus,Cygni|Del:Delphinus,Delphini|Dor:Dorado,Doradus|Dra:Draco,Draconis|Equ:Equuleus,Equulei|Eri:Eridanus,Eridani|For:Fornax,Fornacis|Gem:Gemini,Geminorum|Gru:Grus,Gruis|Her:Hercules,Herculis|Hor:Horologium,Horologii|Hya:Hydra,Hydrae|Hyi:Hydrus,Hydri|Ind:Indus,Indi|Lac:Lacerta,Lacertae|Leo:Leo,Leonis|LMi:Leo Minor,Leonis Minoris|Lep:Lepus,Leporis|Lib:Libra,Librae|Lup:Lupus,Lupi|Lyn:Lynx,Lyncis|Lyr:Lyra,Lyrae|Men:Mensa,Mensae|Mic:Microscopium,Microscopii|Mon:Monoceros,Monocerotis|Mus:Musca,Muscae|Nor:Norma,Normae|Oct:Octans,Octantis|Oph:Ophiuchus,Ophiuchi|Ori:Orion,Orionis|Pav:Pavo,Pavonis|Peg:Pegasus,Pegasi|Per:Perseus,Persei|Phe:Phoenix,Phoenicis|Pic:Pictor,Pictoris|Psc:Pisces,Piscium|PsA:Piscis Austrinus,Piscis Austrini|Pup:Puppis,Puppis|Pyx:Pyxis,Pyxidis|Ret:Reticulum,Reticuli|Sge:Sagitta,Sagittae|Sgr:Sagittarius,Sagittarii|Sco:Scorpius,Scorpii|Scl:Sculptor,Sculptoris|Sct:Scutum,Scuti|Ser:Serpens,Serpentis|Sex:Sextans,Sextantis|Tau:Taurus,Tauri|Tel:Telescopium,Telescopii|Tri:Triangulum,Trianguli|TrA:Triangulum Australe,Trianguli Australis|Tuc:Tucana,Tucanae|UMa:Ursa Major,Ursae Majoris|UMi:Ursa Minor,Ursae Minoris|Vel:Vela,Velorum|Vir:Virgo,Virginis|Vol:Volans,Volantis|Vul:Vulpecula,Vulpeculae""".split("|"))
GREEK = dict(Alp="Alpha", Bet="Beta", Gam="Gamma", Del="Delta", Eps="Epsilon", Zet="Zeta", Eta="Eta", The="Theta", Iot="Iota", Kap="Kappa", Lam="Lambda", Mu="Mu", Nu="Nu", Xi="Xi", Omi="Omicron", Pi="Pi", Rho="Rho", Sig="Sigma", Tau="Tau", Ups="Upsilon", Phi="Phi", Chi="Chi", Psi="Psi", Ome="Omega")
PREFER = {"Rigil Kentaurus": "Alpha Centauri"}

out, seen = [], set()
for s in json.load(open(sys.argv[1])):
    if s["con"] not in CON or not 4 <= s["ly"] <= 131 or s["mag"] > 5.6:
        continue
    bayer, flam, con, _gl, _hd = s["d"].split("|")
    nom, gen = CON[con].split(",")
    letter, _, num = bayer.partition("-")
    name = PREFER.get(s["name"], s["name"])
    if not name:
        name = f"{GREEK[letter]}{num and ' ' + num} {gen}" if letter in GREEK else f"{flam} {gen}" if flam else ""
    if not name or s["name"] == "Toliman" or name in seen:
        continue
    seen.add(name)
    out.append(dict(name=name, proper=bool(s["name"]), con=nom, ly=s["ly"], ra=s["ra"], dec=s["dec"], mag=s["mag"]))
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, separators=(",", ":"))
print(len(out), "stars;", sum(s["proper"] for s in out), "with proper names")
