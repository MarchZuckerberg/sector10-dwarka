# Sector 10 Dwarka (New Delhi 110075) — 3D Visual Bible

Builder-ready look-development specification for the 1:1 3D replica of **Sector 10, Dwarka, New Delhi** (`28.5811°N, 77.0574°E`). Grounded in real-world DDA sub-city planning, DMRC Blue Line architecture, verified local plazas/shops, and authentic Delhi lighting/atmospherics.

---

## 1. Overall Urban Character & Ground Plane

Sector 10 Dwarka is a planned Delhi Development Authority (DDA) sub-city grid: wide, tree-lined avenues with a clean, slightly sun-baked North Indian concrete-and-stucco palette.

### Roads & Curbs
| Element | Spec / Dimensions | Color / Hex | PBR (`roughness` / `metalness`) |
| --- | --- | --- | --- |
| Primary arterial asphalt | 4–6 lanes divided, 18–24 m total | `#3A3D42` (sun-bleached charcoal) | `0.88 / 0.02` |
| Sector internal roads | 2–3 lanes, 9–12 m | `#43464B` (dustier warm grey) | `0.90 / 0.02` |
| Road edge dust / shoulder | 0.4–0.8 m fade along curb | `#7D7466` | `0.95 / 0.00` |
| Lane dashes & zebra crossings | 0.15 m wide, weathered white | `#DDDAD2` | `0.78 / 0.00` |
| Concrete curb blocks | 0.20 m high × 0.25 m deep, alternating 1.0 m stripes | **Yellow** `#D4A12A` / **Black** `#252629` | `0.82 / 0.00` |
| Central road median | 1.2–2.0 m wide, raised curb + hedge/bougainvillea strip | Soil `#6B5B47`, curb `#D4A12A`/`#252629` | `0.92 / 0.00` |

### Footpaths & Boundary Walls
- **Footpaths**: 2.5–4.0 m wide on arterial roads (1.8–2.5 m on internal roads), elevated `0.18 m` above asphalt. Finished in interlocking zigzag concrete paver tiles — alternating **muted grey** `#9E9A92` and **faded terracotta red** `#9E6354` (`roughness: 0.85`). Tactile yellow warning strips (`#D9AE38`) near metro exits.
- **Boundary Walls (CGHS & Parks)**:
  - Total height `2.1–2.4 m`: `0.9 m` plastered solid masonry base + `1.2–1.5 m` vertical black wrought-iron spear/bar grille.
  - Plastered pillars every `3.5–4.5 m` (`0.40 × 0.40 m` square) capped with sloped coping stones.
  - Pillar / base colors: **Warm Cream** `#DFD3BF`, **Sandstone Ochre** `#C8A87E`, or **Terracotta Accent** `#B4694D`.
  - Grille ironwork: Matte weathered black `#232629` (`roughness: 0.55, metalness: 0.70`), sometimes accented with dark green `#2A4736` in DDA parks.

---

## 2. Hero Landmarks

### 2.1 Dwarka Sector 10 Metro Station (DMRC Blue Line — Code `DST`)
- **Real-world baseline**: Opened 1 April 2006 (`28°34'52"N, 77°03'27"E`). Elevated double-track broad gauge (`1,676 mm`), side platforms (**Platform 1**: eastbound → *Noida Electronic City / Vaishali*; **Platform 2**: westbound → *Dwarka Sector 21*), 25 kV AC overhead catenary.
- **Structure & Elevation**:
  - **Viaduct**: Precast concrete box girder deck at `~8.5–9.5 m` above road, supported on flared circular/octagonal concrete piers (`1.8–2.2 m` dia, every `22–28 m`). Color: warm weathered concrete `#B5AEA2` (`roughness: 0.86`).
  - **Parapet / Acoustic Side Walls**: Concrete `#C4BCB0` with a signature **DMRC Blue horizontal fascia band** `#0052A5` (`roughness: 0.40, metalness: 0.15`).
  - **Concourse Level (L1)**: Glazed aluminum curtain wall (`#5C7688` tinted glass, `roughness: 0.12, metalness: 0.35`, brushed aluminum mullions `#B8BEC4`) + cream/light-grey ACP cladding panels `#D4D2CC` (`roughness: 0.45, metalness: 0.25`).
  - **Platform Level (L2) & Roof**: Iconic DMRC **curved vaulted steel truss roof** (gentle barrel arch spanning ~22–26 m width, apex `~17–19 m` above road). Painted **light steel grey** `#A4AAB0` (`metalness: 0.60, roughness: 0.38`) with bolted tubular ribs every `6 m`.
  - **Roof Cladding**: Alternating corrugated off-white/silver metal sheets (`#C8CCD0`) and translucent **sky-blue/frosted polycarbonate skylight panels** (`#B8D4E6`, emissive glow at night from interior platform tubes `#DCEEFF`).
  - **Access Structures**: Covered external staircases + escalator shafts projecting symmetrically on both sides of the road, framed in dark grey steel with blue fascia strips and glass balustrades.
- **Exact Signage**:
  - Primary station fascia board: Deep **DMRC Blue** `#004B9B` background, crisp **white** `#F7F9FC` bilingual text:
    - Line 1 (Hindi): `द्वारका सेक्टर-10`
    - Line 2 (English): `DWARKA SECTOR-10`
    - Circular DMRC red/white roundel logo (`#D62828` ring/slash, white interior).
  - Sponsorship header (subtle variant): `PNB DWARKA SECTOR-10`.
  - Platform edge / direction signs: Blue bar with white arrows (`→ Noida Electronic City / Vaishali` | `← Dwarka Sector 21`).
  - Overhead road gantry signs leading to station: Blue `#0B569E` reflective board with white metro icon and arrows.
- **Delhi Metro Train (Blue Line — Mitsubishi/Hyundai Rotem)**:
  - 6-to-8 coach articulated trainset. Coach dims: `~21.5 m` long × `3.2 m` wide × `3.8 m` tall (broad gauge).
  - Exterior body: **Brushed Stainless Steel / Silver** `#C7CDD4` (`metalness: 0.78, roughness: 0.26`).
  - Livery stripe: **DMRC Blue Line royal blue band** `#0066B8` running continuously above & below the dark-tinted flush window band (`#1F2A33`, `roughness: 0.10`), subtle crimson DMRC door accent `#C83232` on older rakes.
  - Headlight cluster: Warm-white twin LEDs (`#FFF5DC`) + amber destination matrix (`DWARKA SEC-21` / `NOIDA ELEC CITY`).
  - Interior glow visible through windows at dusk/night: Cool white `#E6F2FF`.

### 2.2 Central Market (Sector 10 Main Market)
Multi-building cluster of **3–4 storey** commercial plazas (height `12–16 m`), ground floor `3.8–4.2 m` tall with recessed colonnaded shop bays (`1.5–2.0 m` deep walkway overhang) and continuous signboard fascia strips.

- **Verified Plazas & Tenants (for authentic signage textures)**:
  - **Manish Gauri Plaza** (Plot No. 17): `SHAHI DAHI BHALLE` (G-1, saffron/red awning `#C94A22`), `VAN HEUSEN` (G-2/3, dark charcoal/white).
  - **Apra Plaza II** (Plot No. 14): `STATE BANK OF INDIA` (`#1C5DA6` blue & cyan circle logo).
  - **Aditya Complex** (Plot No. 6): `BAAP OF ROLLS` (G-10, black/yellow/red signboard).
  - **Classic Airport Tower** (Plot No. 15): `My Jio Store` (G-4, bold red `#D71920` / Jio blue `#0F3CC9` fascia).
  - **Manish Royal Plaza** (Plot No. 19): `CLOVE DENTAL` (1st floor, teal/blue `#007C92` & white), `APOLLO PHARMACY` (green `#1B8A4B` & orange/yellow accents).
  - **Additional real Sector 10 tenants**: `HDFC BANK` (navy `#004C8F` + red `#ED232A` square), `ROLLS KING` (red/yellow `#E6392E` / `#F7B731`), `SHAKE BABA` (playful magenta/yellow/white), `Sardar Ji Punjabi Restaurant`, `Haristo Pizzeria × Khadak Singh Da Dhaba`.
- **Facade Materials & Palette**:
  - Upper storeys clad in grid-panel **ACP (Aluminium Composite Panel)**:
    - Warm Graphite Grey: `#606469` (`roughness: 0.42, metalness: 0.35`)
    - Corporate Navy: `#273A57`
    - Deep Maroon / Oxblood accent bands: `#6E2C2E`
    - Cream / Sand stone-paint piers: `#D8CBB8` (`roughness: 0.85`)
  - Continuous ribbon/punched windows with reflective bronze/blue-green tinted glass (`#3F5258`, `roughness: 0.14`).
  - Shopfront bays: Frameless glass doors, rolling steel shutters (semi-open or side housing `#8A8E92`), fabric/polycarbonate **projecting awnings** (`0.8–1.2 m` deep) in terracotta, dark green, maroon, or blue.
  - **LED / Flex Signboards**: Backlit rectangular lightboxes (`2.5–4.5 m × 0.8–1.1 m`) mounted at `3.4–4.2 m` height; glowing cleanly at blue hour and night.
  - Rooftop clutter: AC chiller units, parapet walls (`1.0 m`), occasional telecom mast/dish, and overhead banner frames.

### 2.3 Pinnacle Mall (Sector 10, near Metro Station / NHAI)
- **Scale & Massing**: Prominent **12-storey** commercial/retail landmark (`~46–50 m` total height). Broad 3–4 storey retail podium (`16–18 m`) stepped into a sleeker upper office/commercial tower.
- **Facade Palette & Materials**:
  - **Curtain Wall Glass**: Reflective blue-teal architectural glazing `#3E687B` (`metalness: 0.45, roughness: 0.10`) divided by crisp silver-grey aluminum mullions `#AEB5BC`.
  - **Solid Cladding Bands**: Champagne-silver / pearl-white ACP panels `#D8D7D2` and dark charcoal-slate spandrel bands `#353B42` (`roughness: 0.38, metalness: 0.30`).
  - **Entrance Canopy**: Cantilevered glass-and-steel space-frame canopy projecting `4–6 m` over the main drop-off plaza at `5.5 m` height, with warm recessed downlights (`#FFD8A8`).
  - **Signage**: Large illuminated `PINNACLE MALL` channel letters in brushed white/warm-amber on the upper podium fascia, plus subtle anchor strips (`DECATHLON` blue `#0082C3`, `DAILY DELITE`).
- **Nearby Skyline Context**: *Welcomhotel by ITC Hotels, Dwarka* (District Centre, Plot 3) — warm sandstone/ivory contemporary hotel block (`#D9CEB8`) with dark recessed glazing bands.

### 2.4 Ramlila Ground & Golok Dham Temple
- **Ramlila Ground (Dwarka Sri Ramlila Society, near Max/Muthoot Hospital)**:
  - Expansive flat dusty-green turf & compacted earth ground (`~120–160 m` across), enclosed by low cream/terracotta boundary wall with wide ceremonial steel gates.
  - Perimeter cues: High-mast stadium floodlight poles (`18–22 m`, galvanized steel with cluster LED heads), permanent/modular concrete stage plinth on one edge (festival Ramlila stage backdrop painted saffron/gold/red `#C94A22`, `#D8A236`), decorative entry arch pillars during festive mode, open green lawn border.
- **Golok Dham Temple (Radha Govind Mandir — JKP Centre, est. 2005)**:
  - Low-to-mid-rise devotional complex facing a neat paved forecourt.
  - **Architecture & Palette**: Graceful North Indian Nagara / Vrindavan-inspired temple silhouette featuring a central **white/ivory marble shikhara (spire)** and smaller flanking *kalasha* domes (`#F1ECE2`, `roughness: 0.48`), warm **sandstone-peach / pale pink stone** lower walls and carved archways (`#D9B4A0` / `#C97A64`), gilded brass finials (`#D4A43C`, `metalness: 0.85, roughness: 0.25`), and a fluttering saffron flag (*dhwaja*) `#E86B1F` at the apex. Warm golden courtyard lighting (`#FFD392`) at dusk/night.

### 2.5 CGHS Housing Societies (Cooperative Group Housing Societies)
Sector 10's dominant visual fabric consists of walled, gated **7–10 storey mid-rise apartment blocks** (`22–32 m` tall including rooftop mumties), surrounded by landscaped setbacks and internal paved parking rings.

- **Real Society Names** (for entrance gate signage):
  `GAYATRI APARTMENTS`, `PACIFIC APARTMENTS`, `AMBA APARTMENTS`, `CHANDANWARI APARTMENTS`, `PANCHSHEEL APARTMENTS`, `ROHIT APARTMENTS`, `SARAL APARTMENTS`, `ANTRIKSH SURUCHI APARTMENTS`, `MASS APARTMENTS`, `SHAKUNTALAM APARTMENTS`, `THE PRESIDENT APARTMENTS`, `DHARAM VIHAR APARTMENTS`, `DDA SFS FLATS`.
- **Stucco Color Palettes** (assign one primary + one trim/accent per society plot so the skyline reads authentic, never monochrome):
  1. **Warm Cream & Terracotta**: Base `#E4D7C1`, Band/Trim `#B86A4B`, Balcony Reveal `#C9B99F`
  2. **Sandstone Ochre & Ivory**: Base `#D8B884`, Band/Trim `#EFE5D3`, Balcony Reveal `#B99562`
  3. **Dusty Peach & Mocha**: Base `#DCAC92`, Band/Trim `#7A5648`, Balcony Reveal `#C69278`
  4. **Pale Butter Yellow & Brick Red**: Base `#E5D29A`, Band/Trim `#9E4B3A`, Balcony Reveal `#CFC08C`
  5. **Muted Sage/Mint & Off-White** (rarer variety): Base `#C7D1C5`, Band/Trim `#EAE6DC`, Balcony Reveal `#A9B5A7`
  6. **Cool Stone Grey & Cream** (newer/repainted blocks): Base `#C6C5C0`, Band/Trim `#EFECE4`, Balcony Reveal `#9F9E99`
  - All exterior stucco: `roughness: 0.88–0.94, metalness: 0.0`.
- **Signature Architectural Details**:
  - **Recessed Balconies**: `1.2–1.5 m` deep, running along living rooms/bedrooms, enclosed with `1.0 m` solid parapet + painted wrought-iron grilles (often full-height white/black/green bird-net or security grilles `#3A3D3F` / `#D8DAD8`).
  - **Split AC Outdoor Units**: Small off-white boxy condensers (`0.8 × 0.55 × 0.3 m`, `#D8D6CF`) mounted irregularly beneath balcony parapets or on side walls.
  - **Rooftop Skyline**:
    - Flat concrete terrace with `1.0 m` parapet wall.
    - **Stairhead / Lift Mumties**: Projecting boxes rising `2.8–3.5 m` above the roof slab, often painted in the society's accent color.
    - **Sintex Water Tanks**: Clusters of vertical cylindrical ribbed plastic tanks (`1.0–1.5 m` dia × `1.2–1.6 m` tall) in **bright royal blue** `#1B5DA8`, **black** `#222428`, or occasional **dark green** `#23533A` (`roughness: 0.45`).
    - Occasional solar water heater panels angled south (`#1D2B42`, metallic frame).
  - **Entrance Gates & Guard Booths**:
    - Monumental arched or flat-beam concrete entrance portal (`4.5–6.0 m` wide, `4.2–5.0 m` tall) displaying the society name in raised painted/brass letters.
    - Compact octagonal/rectangular **security guard cabin** (`2.0 × 2.0 × 2.6 m`) painted cream/ochre with sliding aluminum window and a striped red/white boom barrier (`#D63329` / `#F2F2F2`).

---

## 3. Vegetation & Parks

Dwarka is notably greener than older central Delhi neighborhoods, with mature avenue trees arching over wide footpaths and lush neighborhood DDA parks.

| Species | Role / Placement | Height | Canopy Shape & Spec | Leaf Hex / Seasonal Accent |
| --- | --- | --- | --- | --- |
| **Neem** (*Azadirachta indica*) | Primary arterial & internal avenue shade tree | `10–14 m` | Broad, airy rounded crown (`7–10 m` spread), slightly gnarled grey-brown trunk (`#5A4E42`) | Deep olive-green `#3F5E34`, highlight `#5B7A43` |
| **Ashoka** (*Monoon longifolium*) | Boundary wall rows inside CGHS & parks | `8–12 m` | Tall, narrow conical/columnar spire (`2.0–2.8 m` wide), dense drooping foliage | Rich dark green `#2E4D29` |
| **Peepal** (*Ficus religiosa*) | Park corners, near temples & chowks | `12–16 m` | Wide spreading umbrella crown (`10–13 m` spread), thick buttressed pale-grey trunk (`#7A7268`) | Bright fresh green `#4C7537`, subtle coppery new shoots |
| **Gulmohar** (*Delonix regia*) | Park focal points & wide medians | `8–11 m` | Flat-topped feathery wide umbrella | Bright fern green `#567D3A` + fiery **orange-red blossom clusters** `#D94625` (sparingly accented) |
| **Amaltas** (*Cassia fistula*) | Occasional avenue accent | `7–10 m` | Open arching crown | Medium green `#4F7236` + golden **yellow hanging flowers** `#E8B828` |
| **Jamun** (*Syzygium cumini*) | Park interiors & older avenues | `10–13 m` | Dense globular crown | Glossy deep forest green `#2C4A2B` |
| **Bougainvillea** | Medians, park fences & spilling over CGHS walls | `1.5–3.0 m` | Sprawling woody shrub/vine mass | Dark green `#35502C` + vibrant **magenta** `#B8296B`, **deep pink** `#D1427A`, or **orange-coral** `#D85B35` |

- **Park Lawns**: Slightly warm/sun-dappled Delhi grass `#5F7A3E` (not neon emerald), with concrete jogging tracks (`#B5AFA4`), iron benches (`#2D3830`), and occasional open-air gym gear (bright yellow/blue painted steel `#E2B22C` / `#2A6EA8`).

---

## 4. Street Furniture & Vehicles

### Street Furniture
- **Streetlights**: Tall galvanized octagonal steel poles (`8–10 m` on arterial roads, `6–7 m` on internal roads), brushed metallic grey `#8E959C` (`metalness: 0.75, roughness: 0.40`). Single or twin curved arm brackets over medians. Luminaires glow **warm amber-sodium** `#FFB35C` (older stretches) or **crisp warm-white LED** `#FFE8C2`.
- **Overhead Metro & Traffic Gantries**: Deep blue `#0A529B` aluminum signboards with white Hindi/English legends (`द्वारका सेक्टर-10`, `Sector 10`, `Sector 11`).
- **Traffic Signals**: Matte black tubular poles with green/amber/red round aspects (`#1ED760`, `#F5A623`, `#FF3B30`).
- **Pedestrian Props**: Concrete/green metal dustbins, bus stop shelters (modern stainless-steel curved roof `#B8BFC6` with polycarbonate back, blue/orange DTC route strip).

### Vehicles (Exact Real-World Scale & Livery)
| Vehicle | Dimensions (L × W × H) | Body Palette | Details |
| --- | --- | --- | --- |
| **Delhi CNG Auto-Rickshaw** | `2.65 × 1.30 × 1.75 m` | Lower body **CNG Bottle Green** `#1E6B3A`; Canopy/hood **Auto Yellow** `#F2C12E` | Open sides, rounded black front mudguard/wheel, dark green vinyl/painted canvas roof, single central round headlight (`#FFE7B0`), tiny taillight pair |
| **DTC Low-Floor AC Bus** | `12.0 × 2.55 × 3.20 m` | **DTC Crimson Red** `#C62828` (AC) | Low-step floor, expansive dark-tinted flush side windows (`#1C262E`), grey roof AC pod `#B8BCBF`, bright amber LED destination board (`728E`, `770B`, `DWARKA SEC-10`) |
| **DTC Low-Floor Non-AC Bus** | `12.0 × 2.55 × 3.20 m` | **DTC Leaf Green** `#2E7D32` | Same low-floor chassis, sliding glass windows, subtle yellow/white `DTC` band |
| **Hatchbacks & Sedans** | `3.8–4.5 × 1.72 × 1.50 m` | Predominantly **Pearl White** `#EBEAE4` & **Metallic Silver** `#BCC2C8`, mixed with **Graphite Grey** `#4F545B`, **Navy** `#233754`, **Maroon** `#6E2930` | Glossy clearcoat (`roughness: 0.20, metalness: 0.35–0.55`), warm-white headlights `#FFF0D1`, ruby taillights `#D92626` |
| **Scooters / Motorcycles** | `1.85 × 0.68 × 1.15 m` | Matte black `#282A2E`, silver `#AEB4BA`, pearl white `#E6E4DE`, muted blue `#34567A` | Compact silhouette parked near Central Market & metro exits |

---

## 5. Authentic Delhi Lighting Palettes

All lighting presets are calibrated for `ACESFilmicToneMapping` + `FogExp2` atmospheric perspective. Notice that **Golden Hour / Delhi Sunset** is the default look—warm amber sun raking across pastel stucco towers, soft dusty golden-rose horizon haze, crisp long shadows, and warm streetlamps just waking up.

### 5.1 Golden Hour / Delhi Sunset *(DEFAULT — `~17:20`)*
- **Mood**: Cinematic, nostalgic Delhi evening. Warm low-angle sunlight (`elevation: ~11–14°`) grazing CGHS balconies and catching the metallic steel roof of the metro station.
- **Sun Light**: Color `#FFAD60` | Intensity `3.2`
- **Sky Zenith**: `#365985` (deep muted dusk blue)
- **Sky Mid**: `#A98686` (soft dusty lavender-rose)
- **Sky Horizon**: `#F2A56B` (warm apricot-amber Delhi glow)
- **Atmospheric Haze (`FogExp2`)**: `#DF9D72` (golden-rose dust veil, moderate soft density)
- **Hemisphere Ambient Fill**: Sky `#8FA4C4` / Ground bounce `#6B4C38` | Intensity `0.85`
- **Artificial Lights (`nightAmount ≈ 0.35`)**: Streetlights just flickering on (`#FFB45E`), subtle warm glow in market shopfronts and metro concourse.
- **Exposure / Bloom**: Exposure `1.02` | Subtle warm bloom on sun horizon & lamps.

### 5.2 Crisp Winter Morning / Midday *(`~12:30`)*
- **Mood**: Clear bright Delhi winter sun (`elevation: ~38–48°`), crisp high-contrast building facades, pale hazy blue horizon.
- **Sun Light**: Color `#FFF5E4` | Intensity `3.6`
- **Sky Zenith**: `#2F6FB0`
- **Sky Horizon**: `#CBD8E2` (classic slight North Indian dust-blue horizon)
- **Atmospheric Haze (`FogExp2`)**: `#C9D4DC` (light crisp haze)
- **Hemisphere Ambient Fill**: Sky `#A8C6E8` / Ground bounce `#8C7E6B` | Intensity `0.95`
- **Artificial Lights (`nightAmount = 0.0`)**: Off.
- **Exposure / Bloom**: Exposure `0.95` | Minimal bloom (highlights only).

### 5.3 Blue Hour / Dusk *(`~18:45`)*
- **Mood**: Deep cobalt twilight sky meeting vibrant warm amber sodium streetlamps and colorful glowing market storefronts.
- **Sun / Residual Glow**: Color `#FF8042` (very low/below horizon, subtle rim) | Intensity `0.65`
- **Sky Zenith**: `#10203E`
- **Sky Mid**: `#253B63`
- **Sky Horizon**: `#6E5870` fading to residual west amber `#B86A52`
- **Atmospheric Haze (`FogExp2`)**: `#2A3652`
- **Hemisphere Ambient Fill**: Sky `#486494` / Ground bounce `#2D2624` | Intensity `0.60`
- **Artificial Lights (`nightAmount ≈ 0.78`)**: Strong warm streetlights (`#FFA94D`), bright metro blue/white fascia & train windows, glowing shop signboards.
- **Exposure / Bloom**: Exposure `1.10` | Moderate bloom on lamps & signs.

### 5.4 Night *(`~21:30`)*
- **Mood**: Lively urban night over Dwarka—amber arteries intersecting a glowing cool-white/blue metro corridor and warm lit residential blocks.
- **Moon / Key Fill**: Color `#7094C8` | Intensity `0.35`
- **Sky Zenith**: `#070D1A` (deep indigo-black, subtle stars)
- **Sky Horizon**: `#182238` (urban light-pollution amber-indigo tint `#262436`)
- **Atmospheric Haze (`FogExp2`)**: `#141A29`
- **Hemisphere Ambient Fill**: Sky `#243354` / Ground bounce `#1A1715` | Intensity `0.42`
- **Artificial Lights (`nightAmount = 1.0`)**:
  - Streetlights (Sodium / Warm LED): `#FFA447`
  - Metro Station Roof & Concourse Glow: `#D4EBFF` (cool blue-white interior contrast) + `#1B78D8` blue fascia
  - Central Market Shopfronts: Multi-colored emissive boxes (`#FFE4B8` warm retail, `#FF5A36` food joints, `#24A860` pharmacies, `#3084E8` banks/ATMs)
  - CGHS Apartment Windows/Balconies: Sparse warm living-room glow (`#FFD28A` / `#FFE3B3`) mixed with occasional cool TV/tube light (`#CFE2FF`)
  - Vehicles: Crisp headlights (`#FFF2D6`) and ruby taillights (`#E02828`)
- **Exposure / Bloom**: Exposure `1.18` | Rich, clean bloom without washout.
