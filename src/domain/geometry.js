export function evaluateSegment(segment, distance) {
  const length = clamp(Number(distance), 0, Number(segment.length ?? 0));
  const start = { x: Number(segment.x ?? 0), y: Number(segment.y ?? 0), hdg: Number(segment.hdg ?? 0) };
  if (segment.type === "arc") return evaluateConstantCurvature(start, length, Number(segment.curvature ?? 0));
  if (segment.type === "spiral") return evaluateSpiral(start, length, Number(segment.curvStart ?? 0), Number(segment.curvEnd ?? 0), Number(segment.length ?? 0));
  if (segment.type === "paramPoly3" || segment.type === "poly3") {
    let p = segment.pRange === "normalized" ? length / (Number(segment.length) || 1) : length;
    const polynomial = (a,b,c,d,t) => ((Number(d ?? 0)*t+Number(c ?? 0))*t+Number(b ?? 0))*t+Number(a ?? 0);
    const derivative = (b,c,d,t) => Number(b ?? 0)+2*Number(c ?? 0)*t+3*Number(d ?? 0)*t*t;
    if (segment.type === "poly3") {
      // Invert arc length: the local u coordinate is not road distance on a curved polynomial.
      const arcLength = (u) => {
        let sum = 0;
        for (let i=0;i<64;i++) sum += Math.hypot(1,derivative(segment.b,segment.c,segment.d,u*(i+.5)/64));
        return sum*u/64;
      };
      let lo=0,hi=length;
      for(let i=0;i<28;i++){const mid=(lo+hi)/2;if(arcLength(mid)<length)lo=mid;else hi=mid;}
      p=(lo+hi)/2;
    }
    const isParam=segment.type === "paramPoly3";
    const u=isParam?polynomial(segment.aU,segment.bU,segment.cU,segment.dU,p):p;
    const v=isParam?polynomial(segment.aV,segment.bV,segment.cV,segment.dV,p):polynomial(segment.a,segment.b,segment.c,segment.d,p);
    const du=isParam?derivative(segment.bU,segment.cU,segment.dU,p):1;
    const dv=isParam?derivative(segment.bV,segment.cV,segment.dV,p):derivative(segment.b,segment.c,segment.d,p);
    return {x:start.x+u*Math.cos(start.hdg)-v*Math.sin(start.hdg),y:start.y+u*Math.sin(start.hdg)+v*Math.cos(start.hdg),hdg:start.hdg+Math.atan2(dv,du)};
  }
  return { x: start.x + Math.cos(start.hdg) * length, y: start.y + Math.sin(start.hdg) * length, hdg: start.hdg };
}

export function pointOnRoad(road, s, lateral = 0) {
  const segments = road?.geometrySegments ?? [];
  const roadS = clamp(Number(s), 0, Number(road?.length ?? 0));
  const segment = segments.findLast((item) => Number(item.s) <= roadS) ?? segments[0] ?? {
    x: road?.origin?.x ?? 0, y: road?.origin?.y ?? 0, hdg: road?.heading ?? 0, s: 0, length: road?.length ?? 0, type: road?.geometry ?? "line"
  };
  const center = evaluateSegment(segment, roadS - Number(segment.s ?? 0));
  return {
    x: center.x - Number(lateral) * Math.sin(center.hdg),
    y: center.y + Number(lateral) * Math.cos(center.hdg),
    heading: center.hdg
  };
}

function evaluateConstantCurvature(start, length, curvature) {
  if (Math.abs(curvature) < 1e-10) return { x: start.x + Math.cos(start.hdg) * length, y: start.y + Math.sin(start.hdg) * length, hdg: start.hdg };
  const hdg = start.hdg + curvature * length;
  return {
    x: start.x + (Math.sin(hdg) - Math.sin(start.hdg)) / curvature,
    y: start.y - (Math.cos(hdg) - Math.cos(start.hdg)) / curvature,
    hdg
  };
}

function evaluateSpiral(start, distance, curvStart, curvEnd, totalLength) {
  const steps = Math.max(8, Math.ceil(distance / 1.5));
  const ds = distance / steps;
  let x = start.x;
  let y = start.y;
  let hdg = start.hdg;
  const slope = totalLength > 0 ? (curvEnd - curvStart) / totalLength : 0;
  for (let index = 0; index < steps; index += 1) {
    const midpoint = (index + 0.5) * ds;
    const curvature = curvStart + slope * midpoint;
    const midpointHeading = hdg + curvature * ds / 2;
    x += Math.cos(midpointHeading) * ds;
    y += Math.sin(midpointHeading) * ds;
    hdg += curvature * ds;
  }
  return { x, y, hdg };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
