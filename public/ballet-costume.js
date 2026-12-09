// A fitted practice leotard is drawn on the torso joints. The short wrap
// skirt follows the hips and leaves both legs visible in a balance.
export function drawPracticeSkirt(g,hip,neck,u,flat) {
  g.save();g.translate(...hip);g.rotate(Math.atan2(neck[0]-hip[0],hip[1]-neck[1])*.55);g.scale(u,u);
  g.fillStyle=flat||'#d5afbf';g.beginPath();g.moveTo(-.091,-.075);
  g.quadraticCurveTo(-.12,.01,-.192,.132);
  g.quadraticCurveTo(-.035,.195,.196,.105);
  g.quadraticCurveTo(.13,.012,.091,-.075);g.closePath();g.fill();
  if(!flat){g.beginPath();g.moveTo(.078,-.064);g.quadraticCurveTo(.055,.04,-.108,.135);
    g.lineWidth=.012;g.strokeStyle='#f5dbe2';g.stroke();}
  g.restore();
}
