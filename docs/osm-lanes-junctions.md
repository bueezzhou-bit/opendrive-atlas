# OSM lane and junction conversion

## Acceptance

Preserve explicit lanes/directional counts and per-lane widths, render lane markings, and distinguish OSM ways, split road segments and synthesized junction roads. Generate trimmed junction approaches and lane-level straight/left/right connecting roads with predecessor/successor and junction laneLink references. Respect oneway, turn:lanes and simple via-node no/only restrictions. Unknown/conditional/via-way restrictions remain pending rather than enabling speculative movements. Crossing ways without a shared node must not connect.

## Width policy

OSM width:lanes with direction suffixes takes priority; otherwise distribute numeric width across driving lanes (explicitly an assumption), then use estimated defaults: motorway 3.75 m, trunk/primary/secondary and links 3.50 m, tertiary/residential/service 3.25 m. OSM class does not uniquely identify a Chinese statutory road class. These are conversion defaults, not a surveyed width or a design-compliance claim. Missing lane counts remain explicitly inferred; contradictory counts are reported.

Sources: [OSM lanes](https://wiki.openstreetmap.org/wiki/Lanes), [Wuhan official street design guidance, section 7](https://zrzyhgh.wuhan.gov.cn/zwgk_18/zcfgyjd/gtzyl/202111/t20211126_1860372.shtml), [Hunan highway project design parameters](https://jtt.hunan.gov.cn/xxgk/zdlyxxgk/zbzb/zbgg/202505/t20250523_33680449.html). Wuhan guidance distinguishes vehicle classes and speeds; it is local guidance, not a nationwide fixed-width table.

## Geometry and limits

Right-hand traffic. Approaches are trimmed within 20% of each segment length at each end. Each connector represents one directed lane movement, using the existing Hermite connector helper and width interpolation. Missing turn tags use inferred lane-order matching and innermost-left/outermost-right choices; no automatic U-turns. Geometry and movement legality remain inferred where OSM lacks evidence. Dense junctions, short approaches, ambiguous restrictions, bridge levels, shared center lanes and roundabouts require explicit validation or pending status. Original OSM remains unchanged.

## Verification

Node tests cover width/count directionality, reverse oneway, markings, four-arm straight/left/right movements, restrictions, lane endpoints, no-shared-node crossings and XML round trips. Desktop browser smoke verifies the actual import and exported junction/lane data. Full XSD/simulator acceptance remains separate.
