/** Additional bays for the existing Atlas cross-floor engineering reference. */
export function crossFloorParkingBays(roadId){
  if(roadId==='parking-lower')return [
    {id:'lower-bay-32',s:32,t:-4.5,length:8,width:3.2,hdg:0},
    {id:'lower-bay-46',s:46,t:-4.5,length:8,width:3.2,hdg:0}
  ];
  if(roadId==='parking-upper')return [
    {id:'upper-bay-230',s:90,t:-4.5,length:8,width:3.2,hdg:0},
    {id:'upper-bay-260',s:120,t:-4.5,length:6,width:3.2,hdg:Math.PI/2},
    {id:'upper-bay-290',s:150,t:-4.5,length:8,width:3.2,hdg:0}
  ];
  return [];
}
