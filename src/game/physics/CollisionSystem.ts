import { clamp } from '../utils/math.js';
import type { VehicleDefinition } from '../types/VehicleTypes.js';

export interface RoadEdgeContact { readonly laneOffset: number; readonly speedLoss: number; readonly cooldown: number; readonly hit: boolean; readonly side: number; readonly strength: number; readonly rebound: number; }
export interface RacerCollisionBody { readonly id?: string; readonly style: VehicleDefinition; readonly minimumSpeed?: number; speed: number; laneOffset: number; targetLane?: number; distance: number; previousDistance?: number; }
export interface CollisionResolution { readonly impulse: number; readonly relativeNormal: number; readonly massA: number; readonly massB: number; }

export function resolveRoadEdgeContact(currentLane: number,requestedLane: number,lateralSpeed: number,safeRoadLimit: number,cooldown: number): RoadEdgeContact{
  const limit=Math.max(0,safeRoadLimit),side=Math.sign(requestedLane)||Math.sign(currentLane)||1;
  const penetration=Math.max(0,Math.abs(requestedLane)-limit);
  if(penetration<=0)return {laneOffset:requestedLane,speedLoss:0,cooldown:Math.max(0,cooldown),hit:false,side:0,strength:0,rebound:0};
  // Keep the vehicle inside the road corridor without braking merely for proximity.
  // A physical hit requires actual outward motion across the edge, not a soft clamp.
  const outwardSpeed=Math.max(0,side*lateralSpeed);
  const actualImpact=outwardSpeed>.65&&penetration>.012;
  const hit=actualImpact&&cooldown<=0;
  const strength=hit?clamp(outwardSpeed/22*.72+penetration/2.2*.28,0,1):0;
  const speedLoss=hit?1.2+strength*8.8:0;
  const rebound=hit?outwardSpeed*(.14+.16*strength):0;
  return {laneOffset:side*limit,speedLoss,cooldown:hit?.48:Math.max(0,cooldown),hit,side,strength,rebound};
}

export function sweptLongitudinalContact(previousGap: number,currentGap: number,halfLength: number): boolean{const inside=Math.min(Math.abs(previousGap),Math.abs(currentGap))<=halfLength;const crossed=(previousGap<0&&currentGap>0)||(previousGap>0&&currentGap<0);return inside||crossed;}

export function sweptPlanarContact(previousLong: number,currentLong: number,previousLateral: number,currentLateral: number,halfLength: number,halfWidth: number): boolean{const dx=currentLong-previousLong,dy=currentLateral-previousLateral,den=dx*dx+dy*dy;const t=den>1e-9?clamp(-(previousLong*dx+previousLateral*dy)/den,0,1):0;const x=previousLong+dx*t,y=previousLateral+dy*t;return Math.abs(x)<=halfLength&&Math.abs(y)<=halfWidth;}

export function racerCollisionMass(style: Pick<VehicleDefinition, 'width' | 'length'>): number{return clamp((style.width*style.length)/22,.82,1.18)}

export function resolveRacerCollision(a: RacerCollisionBody,b: RacerCollisionBody,gap: number,lateral: number,halfLength: number,halfWidth: number,limitA: number,limitB: number): CollisionResolution{
  const sign=Math.abs(gap)>.04?Math.sign(gap):(String(a.id||'a').localeCompare(String(b.id||'b'))<=0?1:-1);
  const massA=racerCollisionMass(a.style),massB=racerCollisionMass(b.style);
  const relativeNormal=(b.speed-a.speed)*sign;
  let impulse=0;
  if(relativeNormal<0){
    const restitution=.14;
    impulse=-(1+restitution)*relativeNormal/(1/massA+1/massB);
    a.speed=Math.max(a.minimumSpeed??0,a.speed-(impulse*sign)/massA);
    b.speed=Math.max(b.minimumSpeed??0,b.speed+(impulse*sign)/massB);
  }
  const side=Math.abs(lateral)>.04?Math.sign(lateral):(String(a.id||'a').localeCompare(String(b.id||'b'))<=0?1:-1);
  const lateralOverlap=Math.max(0,halfWidth-Math.abs(lateral));
  const lateralPush=Math.min(1.35,lateralOverlap*.36);
  const oldLaneA=a.laneOffset,oldLaneB=b.laneOffset;
  a.laneOffset=clamp(a.laneOffset-side*lateralPush*.5,-limitA,limitA);
  b.laneOffset=clamp(b.laneOffset+side*lateralPush*.5,-limitB,limitB);
  if(typeof a.targetLane==='number'&&Number.isFinite(a.targetLane))a.targetLane=clamp(a.targetLane-side*lateralPush*.38,-limitA,limitA);
  if(typeof b.targetLane==='number'&&Number.isFinite(b.targetLane))b.targetLane=clamp(b.targetLane+side*lateralPush*.38,-limitB,limitB);
  const residual=Math.max(0,lateralOverlap-Math.abs(a.laneOffset-oldLaneA)-Math.abs(b.laneOffset-oldLaneB));
  const longitudinalOverlap=Math.max(0,halfLength-Math.abs(gap));
  if(longitudinalOverlap>.05&&(residual>.12||lateralPush<.08)){
    const push=Math.min(1.25,longitudinalOverlap*.42),pushA=push*.5,pushB=push*.5;
    a.distance-=sign*pushA;b.distance+=sign*pushB;
    if(typeof a.previousDistance==='number'&&Number.isFinite(a.previousDistance))a.previousDistance-=sign*pushA;
    if(typeof b.previousDistance==='number'&&Number.isFinite(b.previousDistance))b.previousDistance+=sign*pushB;
  }
  return {impulse,relativeNormal,massA,massB};
}
