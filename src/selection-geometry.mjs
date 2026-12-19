export function insidePolygon(point,polygon){
  let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [x,y]=point,[a,b]=polygon[i],[c,d]=polygon[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
  }return inside;
}
export function enclosedBounds(bounds,polygon){
  const [x,y,r,b]=bounds;return [[x,y],[r,y],[r,b],[x,b]].every(p=>insidePolygon(p,polygon));
}
