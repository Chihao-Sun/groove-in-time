// Each section is a horizontal ellipse in the dancer's own coordinate system.
// The same pose projector drives fabric, limbs, previews and cast shadows.
export function practiceCostume(project, spec) {
  const hipSide = spec.hipLat || 0, shoulderSide = spec.torsoLat || 0;
  const ring = (fraction, width, depth, drop = 0) => {
    const forward = -.01 + (spec.lean + .01) * fraction;
    const side = hipSide + (shoulderSide - hipSide) * fraction;
    const height = spec.hip + (spec.neck - spec.hip) * fraction - drop;
    return Array.from({length: 20}, (_, i) => {
      const angle = 2 * Math.PI * i / 20;
      return project(forward + depth * Math.cos(angle), side + width * Math.sin(angle), height);
    });
  };
  const waist = ring(.27, .083, .067);
  return {
    bodice: [ring(-.10, .082, .068), ring(.04, .102, .078), waist,
      ring(.64, .107, .077), ring(.91, .119, .067), ring(.99, .057, .045)],
    skirt: [waist, ring(.06, .11, .085), ring(0, .172, .132, .110)]
  };
}

function outline(points) {
  const sorted = points.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  const half = ordered => {
    const edge = [];
    for (const p of ordered) {
      while (edge.length > 1) {
        const a=edge[edge.length-2], b=edge[edge.length-1];
        if ((b[0]-a[0])*(p[1]-a[1]) > (b[1]-a[1])*(p[0]-a[0])) break;
        edge.pop();
      }
      edge.push(p);
    }
    edge.pop();
    return edge;
  };
  return half(sorted).concat(half(sorted.reverse()));
}

export function drawPracticeCostume(g, garment, map, flat) {
  function fillSections(rings, color) {
    const projected = rings.map(ring => ring.map(map));
    g.beginPath();
    for (let i = 1; i < projected.length; i++) {
      const edge = outline([...projected[i-1], ...projected[i]]);
      g.moveTo(...edge[0]);
      for (let j = 1; j < edge.length; j++) g.lineTo(...edge[j]);
      g.closePath();
    }
    g.fillStyle = flat || color;
    g.fill();
  }
  fillSections(garment.bodice, '#fffefd');
  fillSections(garment.skirt, '#edeef4');
}
