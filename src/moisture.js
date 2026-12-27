// The visible shower, water held in the tile channels and capillary water
// on stone have different response times. Durations are compressed to suit
// a garden walk. A fresh visit starts in equilibrium with the requested sky.
export function moisture(){
  const film={value:0},runoff={value:0}
  function reset(rain){
    film.value=runoff.value=rain
  }
  function tick(dt,rain,night){
    const drying=dt*(1-.48*night)
    const loss=drying*(.012+.025*film.value)
    film.value=Math.max(rain,film.value-loss)
    runoff.value=Math.max(rain,runoff.value-dt*(.045+.229*runoff.value))
  }
  return {film,runoff,reset,tick}
}
