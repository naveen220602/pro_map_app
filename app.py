# =============================================================
#  PRO MAP EXPLORER - FLASK BACKEND (WITH IV ANALYZER)
#  Multi-poly support + IV/Stat Analysis Integration
# =============================================================

import os
import json
import math
import re
import pandas as pd
from flask import Flask, jsonify, send_from_directory, request
from functools import lru_cache
import werkzeug
from flask import request, jsonify, current_app, send_from_directory
from PIL import Image
import io
import os

# ----------------- CONFIGURATION -----------------
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# Load CSV
CSV_PATH = BASE_DIR / "pro_combined_dataset_CLEAN.csv"
df = pd.read_csv(CSV_PATH, dtype=str).fillna("")

# Load pokemon.json
POKEMON_JSON_PATH = BASE_DIR / "pokemon.json"
with open(POKEMON_JSON_PATH, "r", encoding="utf-8") as f:
    pokemon_data = json.load(f)

# Load region_config.json
REGION_CONFIG_PATH = BASE_DIR / "region_config.json"
REGION_SIZES = {}

if REGION_CONFIG_PATH.exists():
    try:
        with open(REGION_CONFIG_PATH, "r", encoding="utf-8") as f:
            loaded_regions = json.load(f)
            if isinstance(loaded_regions, dict):
                REGION_SIZES.update(loaded_regions)
                region_config = loaded_regions
    except Exception as e:
        print(f"WARNING: Failed to load region_config.json: {e}")
        region_config = {}
else:
    region_config = {}
app = Flask(__name__, static_folder='static', static_url_path='/static')
app.config['JSON_SORT_KEYS'] = False

ZONE_COORDS_PATH = BASE_DIR / "zone_coords.json"
with open(ZONE_COORDS_PATH, "r", encoding="utf-8") as f:
    zone_coords = json.load(f)


# Nature multipliers
NATURES = {
    "Hardy":{"Atk":1.0,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Docile":{"Atk":1.0,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Bashful":{"Atk":1.0,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Quirky":{"Atk":1.0,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Serious":{"Atk":1.0,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Adamant":{"Atk":1.1,"Def":1.0,"SpAtk":0.9,"SpDef":1.0,"Speed":1.0},
    "Lonely":{"Atk":1.1,"Def":0.9,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Naughty":{"Atk":1.1,"Def":1.0,"SpAtk":1.0,"SpDef":0.9,"Speed":1.0},
    "Brave":{"Atk":1.1,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":0.9},
    "Bold":{"Atk":0.9,"Def":1.1,"SpAtk":1.0,"SpDef":1.0,"Speed":1.0},
    "Impish":{"Atk":1.0,"Def":1.1,"SpAtk":0.9,"SpDef":1.0,"Speed":1.0},
    "Lax":{"Atk":1.0,"Def":1.1,"SpAtk":1.0,"SpDef":0.9,"Speed":1.0},
    "Relaxed":{"Atk":1.0,"Def":1.1,"SpAtk":1.0,"SpDef":1.0,"Speed":0.9},
    "Modest":{"Atk":0.9,"Def":1.0,"SpAtk":1.1,"SpDef":1.0,"Speed":1.0},
    "Mild":{"Atk":1.0,"Def":0.9,"SpAtk":1.1,"SpDef":1.0,"Speed":1.0},
    "Quiet":{"Atk":1.0,"Def":1.0,"SpAtk":1.1,"SpDef":1.0,"Speed":0.9},
    "Rash":{"Atk":1.0,"Def":1.0,"SpAtk":1.1,"SpDef":0.9,"Speed":1.0},
    "Calm":{"Atk":0.9,"Def":1.0,"SpAtk":1.0,"SpDef":1.1,"Speed":1.0},
    "Gentle":{"Atk":1.0,"Def":0.9,"SpAtk":1.0,"SpDef":1.1,"Speed":1.0},
    "Sassy":{"Atk":1.0,"Def":1.0,"SpAtk":0.9,"SpDef":1.1,"Speed":0.9},
    "Careful":{"Atk":1.0,"Def":1.0,"SpAtk":0.9,"SpDef":1.1,"Speed":1.0},
    "Timid":{"Atk":0.9,"Def":1.0,"SpAtk":1.0,"SpDef":1.0,"Speed":1.1},
    "Hasty":{"Atk":1.0,"Def":0.9,"SpAtk":1.0,"SpDef":1.0,"Speed":1.1},
    "Jolly":{"Atk":1.0,"Def":1.0,"SpAtk":0.9,"SpDef":1.0,"Speed":1.1},
    "Naive":{"Atk":1.0,"Def":1.0,"SpAtk":0.9,"SpDef":1.0,"Speed":1.1}
}

# ----------------- IV ANALYZER FUNCTIONS -----------------

def parse_pro_paste(paste):
    """Parse PRO Pokémon paste text"""
    # Pokémon name (first word before Level:)
    name_match = re.match(r"(\w+)", paste)
    if not name_match:
        raise ValueError("Could not find Pokémon name.")
    name = name_match.group(1)

    # Level
    level_match = re.search(r"Level:\s*(\d+)", paste)
    if not level_match:
        raise ValueError("Could not find Level in the paste.")
    level = int(level_match.group(1))

    # Nature
    nature_match = re.search(r"(\w+)\s+Nature", paste)
    if not nature_match:
        raise ValueError("Could not find Nature in the paste.")
    nature = nature_match.group(1)

    # IVs
    iv_match = re.search(
        r"IVs:\s*(\d+)\s*HP\s*/\s*(\d+)\s*Atk\s*/\s*(\d+)\s*Def\s*/\s*(\d+)\s*SpA\s*/\s*(\d+)\s*SpD\s*/\s*(\d+)\s*Spe",
        paste
    )
    if not iv_match:
        raise ValueError("Could not find IVs in the paste.")
    ivs = {
        "HP": int(iv_match.group(1)),
        "Attack": int(iv_match.group(2)),
        "Defense": int(iv_match.group(3)),
        "Sp. Attack": int(iv_match.group(4)),
        "Sp. Defense": int(iv_match.group(5)),
        "Speed": int(iv_match.group(6))
    }

    return name, level, nature, ivs


def get_base_stats(name):
    """Get base stats from pokemon.json"""
    for p in pokemon_data:
        if p['name']['english'].lower() == name.lower():
            return p['base']
    return None


def calculate_stat(base, iv, level, nature_multiplier, is_hp=False):
    """Calculate individual stat"""
    if is_hp:
        return math.floor((2 * base + iv) * level / 100) + level + 10
    else:
        return math.floor(((2 * base + iv) * level / 100) + 5) * nature_multiplier


def calculate_stats_from_ivs(name, level, nature, ivs):
    """Calculate all stats from IVs"""
    base_stats = get_base_stats(name)
    if base_stats is None:
        raise ValueError("Pokémon not found in database.")
    
    nature_multipliers = NATURES.get(nature.capitalize(), NATURES["Docile"])
    stats = {}
    
    for stat_key, display_key in [("HP","HP"),("Attack","Attack"),("Defense","Defense"),
                                  ("Sp. Attack","Sp. Attack"),("Sp. Defense","Sp. Defense"),("Speed","Speed")]:
        mult = 1.0 if stat_key=="HP" else nature_multipliers.get(stat_key.replace(" ",""),1.0)
        stats[display_key] = calculate_stat(base_stats[stat_key], ivs[stat_key], level, mult, is_hp=(stat_key=="HP"))
    
    return stats


@lru_cache(maxsize=1)
def total_iv_pmf():
    """Exact PMF for total IVs"""
    single = [1.0/32.0]*32
    pmf = single[:]
    for _ in range(5):
        new = [0.0]*(len(pmf)+len(single)-1)
        for i,p in enumerate(pmf):
            if p==0: continue
            for j,q in enumerate(single):
                new[i+j] += p*q
        pmf = new
    return pmf


def prob_higher_total_iv_exact(your_total):
    """Calculate probability of catching better Pokémon"""
    pmf = total_iv_pmf()
    if your_total >= len(pmf)-1:
        return 0.0
    return sum(pmf[your_total+1:])


# ----------------- DATA LOADING -----------------
if not os.path.exists(CSV_PATH):
    raise FileNotFoundError(f"CSV not found at {CSV_PATH}")


# Normalize column names (strip whitespace) once
df.rename(columns=lambda c: c.strip() if isinstance(c, str) else c, inplace=True)

# Ensure we have a canonical "Rarity" column
if "Rarity" not in df.columns:
    alt_names = [
        "Rarity (Common/Uncommon/Rare)",
        "Rarity(Clean)",
        "RarityClean",
        "rarity",
        "spawn_rarity",
        "rarity_text"
    ]
    for alt in alt_names:
        if alt in df.columns:
            df["Rarity"] = df[alt]
            break
if "Rarity" not in df.columns:
    df["Rarity"] = ""

# Clean rarity once
df["Rarity"] = df["Rarity"].astype(str).str.strip().replace({"nan": ""}).apply(lambda x: x.capitalize() if x else "")

# Convert numeric columns
numeric_cols_candidates = [
    "Min lvl", "Max lvl", "Dex",
    "ExpGiven", "HP", "Attack", "Defense",
    "SpAttack", "SpDefense", "Speed", "TotalEV"
]
for col in numeric_cols_candidates:
    if col in df.columns:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).astype(int)

# Ensure time columns exist
for tcol in ("Morning", "Day", "Night"):
    if tcol not in df.columns:
        df[tcol] = ""

ZONE_COORDS_PATH = os.path.join(app.root_path, "zone_coords.json")
if not os.path.exists(ZONE_COORDS_PATH):
    with open(ZONE_COORDS_PATH, "w", encoding="utf-8") as f:
        json.dump({}, f, indent=2)



# ----------------- HELPERS -----------------

def load_zone_coords():
    try:
        with open(ZONE_COORDS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}



def _truthy(v):
    """Converts any CSV truthy value into a Python boolean."""
    return str(v).strip().lower() in ("1", "true", "t", "yes", "y", "on")


def _row_to_dict(r, coords_map):
    """Convert a pandas Series (row) into the dictionary returned to the frontend."""
    zone = r.get("Zone", "") or ""
    image_file = os.path.basename(r.get("ImagePath", "")) if "ImagePath" in r else ""
    coord = coords_map.get(zone, {"region": "Kanto"})

    def safe_int(key, default=0):
        try:
            return int(r.get(key, default) or default)
        except Exception:
            try:
                return int(float(r.get(key, default)))
            except Exception:
                return default

    rarity_val = (r.get("Rarity", "") or "").strip()
    if not rarity_val:
        for alt in ("Rarity (Common/Uncommon/Rare)", "Rarity(Clean)", "RarityClean"):
            if alt in r and r.get(alt, ""):
                rarity_val = str(r.get(alt, "")).strip()
                break

    return {
        "Name": r.get("Name", "") or "",
        "Zone": zone,
        "Image": image_file,
        "Min_lvl": safe_int("Min lvl", 0),
        "Max_lvl": safe_int("Max lvl", 0),
        "Morning": _truthy(r.get("Morning", "")),
        "Day": _truthy(r.get("Day", "")),
        "Night": _truthy(r.get("Night", "")),
        "ExpGiven": safe_int("ExpGiven", 0),
        "HP": safe_int("HP", 0),
        "Attack": safe_int("Attack", 0),
        "Defense": safe_int("Defense", 0),
        "SpAttack": safe_int("SpAttack", 0),
        "SpDefense": safe_int("SpDefense", 0),
        "Speed": safe_int("Speed", 0),
        "TotalEV": safe_int("TotalEV", 0),
        "Rarity": rarity_val,
        "SpawnType": r.get("Spawn Type", r.get("SpawnType", "")) or "",
        "RodRequired": (r.get("Rod Required", "") or r.get("RodRequired", "") or "").strip(),
        "coord": coord
    }


# ----------------- STATIC FILE ROUTES -----------------

@app.route("/images/<path:filename>")
def serve_images(filename):
    return send_from_directory(IMAGES_DIR, filename)


@app.route("/maps/kanto/<path:filename>")
def serve_kanto(filename):
    return send_from_directory(MAPS_DIR_KANTO, filename)


@app.route("/maps/johto/<path:filename>")
def serve_johto(filename):
    return send_from_directory(MAPS_DIR_JOHTO, filename)


@app.route("/overview/<path:filename>")
def serve_overview(filename):
    folder = os.path.join(app.root_path, "static", "overviews")
    return send_from_directory(folder, filename)


# ----------------- ZONE ROUTES -----------------

@app.route("/api/zones")
def api_zones():
    z = sorted([x for x in df["Zone"].unique() if str(x).strip() != ""])
    return jsonify(z)


@app.route("/api/zone_coords")
def api_zone_coords():
    return jsonify(load_zone_coords())


@app.route("/api/save_coord", methods=["POST"])
def api_save_coord():
    data = request.get_json(force=True)
    zone = data.get("zone")
    region = data.get("region", "Kanto")
    new_poly = data.get("polygon")
    append = data.get("append", False)

    if not zone:
        return jsonify({"error": "missing zone"}), 400

    coords = load_zone_coords()
    prev = coords.get(zone, {})
    old_poly = prev.get("polygon")

    if new_poly:
        if append and old_poly:
            try:
                if isinstance(old_poly[0][0], list):
                    old_poly.append(new_poly)
                    new_poly = old_poly
                else:
                    new_poly = [old_poly, new_poly]
            except Exception:
                pass

        coords[zone] = {"polygon": new_poly, "region": region}
        save_zone_coords(coords)
        _pokemon_rows_for_zone.cache_clear()
        return jsonify({"ok": True})

    return jsonify({"error": "missing polygon"}), 400


@app.route("/api/delete_zone", methods=["POST"])
def api_delete_zone():
    data = request.get_json(force=True)
    zone = data.get("zone")

    coords = load_zone_coords()
    if zone in coords:
        del coords[zone]
        save_zone_coords(coords)
        _pokemon_rows_for_zone.cache_clear()
        return jsonify({"ok": True})

    return jsonify({"error": "not found"}), 404

# Add these imports at the top of app.py
from PIL import Image
import io

# Add this route to your Flask app (around line 280, after other routes)

@app.route("/api/add_region", methods=["POST"])
def api_add_region():
    """Add a new region manually with user-supplied width and height (SAFE VERSION)."""
    try:
        # Check file
        if "file" not in request.files:
            return jsonify({"error": "No file provided"}), 400

        file = request.files["file"]
        region_name = request.form.get("region_name", "").strip()
        width = request.form.get("width", "").strip()
        height = request.form.get("height", "").strip()

        # Validate
        if not region_name:
            return jsonify({"error": "Region name is required"}), 400
        if not width or not height:
            return jsonify({"error": "Width and height are required"}), 400
        if file.filename == "":
            return jsonify({"error": "Empty filename"}), 400

        # Convert width/height
        try:
            width = int(width)
            height = int(height)
        except:
            return jsonify({"error": "Width and height must be integers"}), 400

        # Read image data
        image_data = file.read()

        # Save file
        safe_name = region_name.replace(" ", "_")
        ext = file.filename.rsplit(".", 1)[-1].lower()
        filename = f"{safe_name}.{ext}"

        overview_dir = os.path.join(app.root_path, "static", "overviews")
        os.makedirs(overview_dir, exist_ok=True)

        save_path = os.path.join(overview_dir, filename)
        with open(save_path, "wb") as f:
            f.write(image_data)
        
        # Update memory
        REGION_SIZES[region_name] = {
            "image": filename,
            "w": width,
            "h": height
        }


        if os.path.exists(config_path):
            with open(config_path, "r") as f:
                config = json.load(f)
        else:
            config = {}

        config[region_name] = REGION_SIZES[region_name]

        with open(config_path, "w") as f:
            json.dump(config, f, indent=4)

        return jsonify({
            "status": "ok",
            "region": region_name,
            "image": filename,
            "dimensions": {
                "width": width,
                "height": height
            }
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/api/regions")
def api_regions():
    """Return list of available regions"""
    return jsonify(list(REGION_SIZES.keys()))

@app.route("/api/region_config")
def api_region_config():
    return jsonify(region_config)


# Add this initialization code near the top after REGION_SIZES definition
# Load regions from config file if it exists
# ----------------- POKÉMON ROUTES -----------------

@app.route("/api/pokemon")
def api_pokemon():
    q = request.args.get("q", "").strip()
    times = request.args.get("time", "")
    strict = request.args.get("strict", "").lower() == "true"
    ev = request.args.get("ev", "").strip()
    region = request.args.get("region", "").strip()

    rows = df.copy()
    coords_map = load_zone_coords()

    if region:
        allowed = [z for z, v in coords_map.items() if v.get("region") == region]
        if allowed:
            rows = rows[rows["Zone"].isin(allowed)]

    if q:
        parts = [x.strip().lower() for x in q.split(",") if x.strip()]
        mask = False
        for word in parts:
            mask = mask | rows["Name"].astype(str).str.lower().str.contains(word)
        rows = rows[mask]

    if times:
        selected = [t.strip().capitalize() for t in times.split(",") if t.strip()]
        if strict:
            for t in ["Morning", "Day", "Night"]:
                col = rows[t].astype(str).str.lower().isin(["1", "true", "t", "yes", "y", "on"])
                if t in selected:
                    rows = rows[col]
                else:
                    rows = rows[~col]
        else:
            mask = False
            for t in selected:
                col = rows[t].astype(str).str.lower().isin(["1", "true", "t", "yes", "y", "on"])
                mask = mask | col
            rows = rows[mask]

    if ev:
        evmap = {
            "hp": "HP", "attack": "Attack", "defense": "Defense",
            "spattack": "SpAttack", "spdefense": "SpDefense", "speed": "Speed"
        }
        col = evmap.get(ev.lower())
        if col and col in rows.columns:
            rows = rows[pd.to_numeric(rows[col], errors="coerce").fillna(0).astype(int) > 0]
    
    rarity = request.args.get("rarity", "").strip()
    if rarity:
        rows = rows[ rows["Rarity"].str.lower() == rarity.lower() ]

    out = []
    for _, r in rows.iterrows():
        out.append(_row_to_dict(r, coords_map))
    return jsonify(out)


@lru_cache(maxsize=1024)
def _pokemon_rows_for_zone(zone):
    sub = df[df["Zone"] == zone]
    coords_map = load_zone_coords()
    return [_row_to_dict(r, coords_map) for _, r in sub.iterrows()]


@app.route("/api/pokemon_by_zone")
def get_pokemon_by_zone():
    zone = request.args.get("zone", "")
    if not zone:
        return jsonify({"error": "missing zone parameter"}), 400
    return jsonify(_pokemon_rows_for_zone(zone))


# ----------------- IV ANALYZER ROUTES -----------------

@app.route("/api/analyze_iv", methods=["POST"])
def api_analyze_iv():
    """Analyze Pokémon IVs from PRO paste"""
    try:
        data = request.get_json(silent=True)
        if not data:
            # fallback: handle raw text
            paste = request.form.get("paste") or request.data.decode("utf-8")
        else:
            paste = data.get("paste", "")

        
        if not paste:
            return jsonify({"error": "No paste data provided"}), 400
        
        # Parse the paste
        name, level, nature, real_ivs = parse_pro_paste(paste)
        
        # Calculate perfect stats (31 IVs)
        perfect_ivs = {k: 31 for k in real_ivs}
        best_stats = calculate_stats_from_ivs(name, level, nature, perfect_ivs)
        your_stats = calculate_stats_from_ivs(name, level, nature, real_ivs)
        
        # Calculate match percentages
        match_percent = {stat: round(your_stats[stat]/best_stats[stat]*100, 2) for stat in best_stats}
        overall_match = round(sum(your_stats.values())/sum(best_stats.values())*100, 2)
        
        # Calculate IV statistics
        your_total_iv = sum(real_ivs.values())
        prob_better_total = prob_higher_total_iv_exact(your_total_iv) * 100
        
        # Determine rarity color
        if prob_better_total < 2:
            rarity_color = "blue"
        elif prob_better_total < 5:
            rarity_color = "green"
        elif prob_better_total < 30:
            rarity_color = "yellow"
        else:
            rarity_color = "red"
        
        return jsonify({
            "success": True,
            "pokemon": {
                "name": name,
                "level": level,
                "nature": nature
            },
            "ivs": real_ivs,
            "stats": {
                "your": your_stats,
                "perfect": best_stats,
                "match_percent": match_percent
            },
            "analysis": {
                "overall_match": overall_match,
                "total_iv": your_total_iv,
                "max_total_iv": 186,
                "prob_better": round(prob_better_total, 6),
                "rarity_color": rarity_color
            }
        })
        
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Analysis failed: {str(e)}"}), 500


@app.route("/api/natures")
def api_natures():
    """Get list of all natures"""
    return jsonify(sorted(NATURES.keys()))
@app.route("/static/sprites/ani/<path:filename>")
def serve_gif_sprites(filename):
    folder = os.path.join(app.root_path, "static", "sprites", "ani")
    return send_from_directory(folder, filename)


# ----------------- ENTRY -----------------

if __name__ == "__main__":
    app.run("127.0.0.1", 5000, debug=True)