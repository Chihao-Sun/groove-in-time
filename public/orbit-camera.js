// Pinhole camera in ring-radius units. Positive y approaches the camera.
// The screen's remaining roll is applied by the caller.
export const elevation = .715;
const horizontal = Math.sqrt(1-elevation*elevation);
const distance = 30;
export const globeRadius = .355;
export const projectedGlobeRadius = globeRadius / Math.sqrt(1-(globeRadius/distance)**2);
export const roll = -23*Math.PI/180;
const c=Math.cos(roll), s=Math.sin(roll);
export function cameraScale(y,z=0) {
  return distance / (distance-horizontal*y-elevation*z);
}
export function projectOrbit(x,y,z=0) {
  const scale=cameraScale(y,z), v=elevation*y-horizontal*z;
  return [(c*x-s*v)*scale,(s*x+c*v)*scale];
}
export function unprojectOrbit(dx,dy) {
  const u=c*dx+s*dy,v=-s*dx+c*dy;
  const y=v/Math.max(.05,elevation+horizontal*v/distance);
  return [u/cameraScale(y),y];
}

// A projected circle is an ellipse. Using its exact conic removes raster seams
// and gives even the faintest dust band one continuous anti-aliased edge.
export function orbitEllipse(radius) {
  const k=horizontal*radius/distance, den=1-k*k;
  return {y:elevation*radius*k/den,rx:radius/Math.sqrt(den),ry:elevation*radius/den};
}
