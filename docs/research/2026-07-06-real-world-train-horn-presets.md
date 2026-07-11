# Real-World Train Horn Preset Research

This list seeds future HornSim presets. It separates source-backed facts from inferred simulation defaults so the app can show honest assumptions beside each preset.

## Source Notes

- Nathan Airchime official site: confirms Nathan manufactures locomotive air horns, says K/C/P/KSJ/heated horns are configurable from single through five chime models, and says assemblies are tested/certified for pitch, frequency, and decibel rating. Source: https://nathanairchime.com/
- Precision Parts NW document index: lists historical Nathan, Leslie, Wabco/Westinghouse documents and specific K5LA, PC-12345, K5HL, K5H, K5LLA, P-series, Leslie, and Wabco document groups. Source: https://www.precisionpartsnw.com/docs/MP
- HornBlasters Nathan Airchime overview/product pages: retailer source for published dimensions, weight, port, operating pressure on several refurbished/kit horns. Use as product-listing evidence, not as manufacturer engineering drawings. Sources: https://hornblasters.com/pages/nathan-airchime-train-horns and https://hornblasters.com/products/airchime-p5-544k-train-horn-kit
- Locomotive horn reference pages and wiki pages: useful for historical model families, bell/chime arrangements, and common railroad usage, but source quality varies. Use these as non-authoritative references until primary documents are linked in-app.

## Preset Candidates

| Preset | Family | Chimes | App Category | Source-Backed Fields | Simulation Defaults To Infer |
| --- | --- | ---: | --- | --- | --- |
| Nathan AirChime K5LA | Nathan K series | 5 | Real train horn | Common North American five-chime K-series horn; retailer dimensions around 19 in length, 29.75 in width, 9.25 in height, 1/2 in NPT port in product listings; K bell frequencies are often listed as D#4/F#4/G#4/B4/D#5 for K5LA. | Sand-cast/cast aluminum body, wall thickness from measured approximation, five parallel exponential bell segments, 110-150 psi airflow presets, visible source confidence labels. |
| Nathan AirChime P5 | Nathan P series | 5 | Real train horn | Retailer listings publish about 19.5 in length, 19.75 in width, 10 in height, 30 lb, 1/2 in NPT port; P series is described as sand-cast with longer bells than M series in reference material. | Five longer bell profiles, cast aluminum, mellow tone metadata, pressure presets, approximate bell frequencies until sourced from a primary P-series document. |
| Nathan AirChime K3LA/K3H | Nathan K series | 3 | Real train horn | Retailer overview lists K3 family dimensions and weight; K-series is a current configurable Nathan family. | Three-bell manifold, K bell subset, commuter/freight usage tags, approximate 110-150 psi operating pressure. |
| Nathan AirChime K5HL | Nathan K series | 5 | Real train horn | Precision Parts NW index lists K5HL drawing/document references; modern freight usage is widely documented in secondary references. | Five-bell lower-pitched modern GE-style profile, aluminum body, pressure defaults, bell frequencies from source-backed K-bell table where available. |
| Nathan AirChime K5LLA | Nathan K series | 5 | Real train horn | Precision Parts NW index lists K5LLA document references; secondary references describe modern EMD usage. | Five-bell lower-pitched modern EMD-style profile, aluminum body, pressure defaults, assumption notes. |
| Nathan AirChime PC-12345 / P-12345 | Nathan P series | 5 | Real train horn | Precision Parts NW index lists a PC-12345 five-chime air horn document; P-series family is documented as configurable. | P-series long-bell five-chime geometry, source link field, frequency values from later primary document extraction. |
| Leslie SuperTyfon S5T / RS5T | Leslie SuperTyfon | 5 | Real train horn | Secondary sources describe Leslie SuperTyfon five-chime locomotive horns and long railroad usage; HornBlasters history describes multi-tone Chime-Tone/SuperTyfon lineage. | Five Tyfon-style bells on a manifold, cast metal body, high-output warning tone assumptions, source quality warning until primary Leslie drawings are added. |
| Leslie S3L / RS3L | Leslie SuperTyfon | 3 | Real train horn | Secondary sources identify S3L/RS3L as common three-chime locomotive horns. | Three-bell Leslie profile, cast metal body, historic railroad usage tags, approximate frequencies. |
| Wabco / Westinghouse E2 | Wabco/Westinghouse | 1 | Real train horn | Precision Parts NW index includes Westinghouse/Wabco documents; secondary sources identify E2 as a classic single-note honker. | Single-bell honker profile, cast metal body, single-frequency reference, source quality warning until primary sheet extracted. |
| Nathan AirChime M5 | Nathan M series | 5 | Historic train horn | Precision Parts NW collection index lists multiple M-series examples; secondary references describe M5 as a historic five-chime collector horn. | Historic five-bell profile, heavier manifold assumptions, metadata marking it as historic/reference rather than current production. |

## App Requirements From Research

- Preset cards must include a procedural vector silhouette instead of external photos, avoiding rights issues while still showing the modeled bell layout.
- Each real-world preset must include source URLs, source confidence, and assumption notes.
- Preset details must show material composition, wall thickness, dimensions, airflow/pressure defaults, frequency targets, chime count, and modeled vector geometry.
- Search must match manufacturer, model, family, chime count, railroad usage tags, and material.
- Where exact primary dimensions or frequencies are missing, the app must label values as approximate and editable.

## Wave 9 Implementation Notes

- Added first-pass metadata-rich presets for Nathan AirChime K5LA, P5/P-12345, K3LA, K5HL, K5LLA, Leslie S5T/RS5T, Leslie S3L/RS3L, Wabco/Westinghouse E2, and Nathan AirChime M5.
- Stored note/frequency data as `engineering-estimate` metadata. Manufacturer pages confirm product families, but public primary frequency/dimension tables are incomplete for several vintage horns.
- Generated bell lengths from quarter-wave estimates using listed note frequencies and stored the calculation caveat in each preset's calibration notes.
- Stored operating pressure and airflow as editable simulation defaults rather than certified factory ratings.
