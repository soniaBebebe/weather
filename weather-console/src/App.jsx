import { useState, useEffect, useMemo } from 'react'
import './App.css'
import {LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar} from "recharts";

const UNITS=["C", "F"];

const MAX_CUSTOM=6;

function loadCustomCities(){
  try{
    const arr=JSON.parse(loadSaved("wx-custom", "[]"));
    if(!Array.isArray(arr)) return[];
    return arr.filter((c)=> c && typeof c.id ==="string" && typeof c.name === "string" && Number.isFinite(c.lat) && Number.isFinite(c.lon))
    .slice(0, MAX_CUSTOM)
    .map((c)=>({...c, custom:true}));
  }
  catch{
    return [];
  }
}

async function searchCities(query) {
  const url = `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(query)}&count=5&language=ru&format=json`;
  const res = await fetch(url);
  if(!res.ok) throw new Error("geocoding " + res.status);
  const json=await res.json();
  return (json.results || []).map((r)=>({
    id: `g${r.id}`,
    name: r.name,
    region:[r.admin1, r.country].filter(Boolean).join(","),
    lat:r.latitude,
    lon:r.longitude,
  }))
}

const toUnit=(c,unit) =>
(unit==="F"? (c*9)/5 + 32 : c);
const fmtTemp = (c,unit)=>`${Math.round(toUnit(c,unit))} ${unit}`;

function loadSaved(key, fallback){
  try{
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch{
    return fallback;
  }
}

function save(key, value){
  try{
    if(value===null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch{

  }
}

async function fetchForecast(city){
  const url=`https://api.open-meteo.com/v1/forecast` + `?latitude=${city.lat}&longitude=${city.lon}` + `&current_weather=true` + `&hourly=temperature_2m,cloud_cover` + `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset` + `&timezone=auto`;
  try{
    const res = await fetch(url);
    if(!res.ok) throw new Error("Ошибка запроса: "+res.status);
    return await res.json();
  } catch{
    return buildFallback(city);
  }
  
}

const ARCHIVE_DELAY_DAYS=5;

function fmtDate(d){
  return d.toISOString().slice(0,10); //"2026-10-28"
}

async function fetchHistorical(city){
  const end=new Date();
  end.setDate(end.getDate()-ARCHIVE_DELAY_DAYS);
  const start=new Date();
  start.setDate(start.getDate()- ARCHIVE_DELAY_DAYS-6);
  const url = `https://archive-api.open-meteo.com/v1/archive` + 
  `?latitude=${city.lat}&longitude=${city.lon}` + 
  `&start_date=${fmtDate(start)}&end_date=${fmtDate(end)}` + 
  `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum` + 
  `&timezone=auto`;
  try{
    const res=await fetch(url);
    if (!res.ok) throw new Error("bad response");
    return await res.json();
  } catch{
    return buildHistoryFallback(city);
  }
} 

function buildHistoryFallback(city){
  const seed=city.id.split("").reduce((acc,ch)=> acc + ch.charCodeAt(0),0);
  const base = 12+(seed % 15);
  const time=[],max=[],min=[],precip=[];
  for(let i=0; i<7; i++){
    const d=new Date();
    d.setDate(d.getDate()-ARCHIVE_DELAY_DAYS-6+i);
    time.push(fmtDate(d));
    max.push(+(base+3+Math.sin(i)*2).toFixed(1));
    min.push(+(base-4+Math.sin(i)*2).toFixed(1));
    precip.push(+(Math.max(0, Math.sin(i*1.7))*4).toFixed(1));
  }
  return{
    daily:{time,temperature_2m_max:max, temperature_2m_min:min, precipitation_sum:precip},
    _fallback:true,
  };
}
function HistoryChart ({history,unit}){
  const d=history.daily;
  const rows=d.time
  .map((t,i)=>({
    day: new Date(t+"T12:00:00").toLocaleDateString("ru-RU", {weekday:"short"}),
    max:d.temperature_2m_max[i]==
      null?null: +toUnit(d.temperature_2m_max[i], unit).toFixed(1),
    min:d.temperature_2m_min[i]==
      null?null: +toUnit(d.temperature_2m_min[i], unit).toFixed(1),
    precip:d.precipitation_sum[i],
  })).filter((r)=> r.max !=null && r.min !=null);
  const tip={
    background:"var(--panel)",
    border:"1px solid var(--line)",
    fontFamily: "var(--font-mono)",
    fontSize:12
  };
  return(
    <>
      <ResponsiveContainer width="100%" height={130}>
        <LineChart data={rows} margin={{top:4, right:8, left:0, bottom:0}}>
          <CartesianGrid stroke='var(--line)' vertical={false}></CartesianGrid>
          <XAxis dataKey="day" stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={{stroke:"var(--line)"}}/>
          <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} unit="C" width={40}/>
          <Tooltip contentStyle={tip}/>
          <Line type="monotone" dataKey="max" name="макс" stroke="var(--amber)" strokeWidth={2} dot={false}/>
          <Line type="monotone" dataKey="min" name="мин" stroke="var(--cyan)" strokeWidth={2} dot={false}/>
        </LineChart>  
      </ResponsiveContainer>
      <ResponsiveContainer width="100%" height={90}>
        <BarChart data={rows} margin={{top:4, right:8, left:0, bottom:0}}>
          <XAxis dataKey="day" stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={{stroke:"var(--line)"}}/>
          <YAxis stroke="var(--muted)" fontSize={10} tickLine={false} axisLine={false} unit="mm" width={40}/>
          <Tooltip contentStyle={tip}/>
          <Bar dataKey="precip" name="осадки" fill="var(--cyan)" radius={[3,3,0,0]}/>
        </BarChart>
      </ResponsiveContainer>
      </>
  )
}



function buildFallback(city){
  const seed=city.id.split("").reduce((acc, ch)=> acc+ch.charCodeAt(0),0);
  const temp=12+(seed %15);
  const hourlyTime=[];
  const hourlyTemp=[];
  const hourlyCloud=[];
  const now=new Date();
  const dailySunrise=[];
  const dailySunset=[];
  for (let i=0; i<24; i++){
    const t=new Date(now);
    t.setHours(now.getHours()+i,0,0,0);
    hourlyTime.push(t.toISOString());
    hourlyTemp.push(+(temp+Math.sin(i/4)*3).toFixed(1));
    hourlyCloud.push(Math.round(50+Math.sin(i/3+seed)*30));
  }
  const dailyTime=[];
  const dailyMax=[];
  const dailyMin=[];
  const dailyPrecip=[];

  for(let i=0; i<7; i++){
    const d=new Date(now);
    d.setDate(now.getDate()+i);
    dailyTime.push(d.toISOString().slice(0,10));
    dailyMax.push(+(temp+3+Math.sin(i/2)*2).toFixed(1));
    dailyMin.push(+(temp-4+Math.sin(i/2)*2).toFixed(1));
    dailyPrecip.push(+(Math.max(0,Math.sin(i*1.3+seed))*5).toFixed(1));
    dailySunrise.push(`${dailyTime[i]}T07:${String(10+i*2).padStart(2,"0")}`);
    dailySunset.push(`${dailyTime[i]}T17:${String(40-i*2).padStart(2,"0")}`);
  }

  const pad=(n)=>String(n).padStart(2,"0");
  const localNow=`${dailyTime[0]}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

  return{
    current_weather:{temperature: temp, weathercode:1, time:localNow},
    hourly:{time:hourlyTime, temperature_2m:hourlyTemp, cloud_cover:hourlyCloud},
    daily:{time:dailyTime, temperature_2m_max:dailyMax, temperature_2m_min: dailyMin, precipitation_sum:dailyPrecip, sunrise:dailySunrise, sunset:dailySunset},
    _fallback:true,
  };
}

const CITIES=[
  {id: 'sf', name:"San Francisco", region:"California, US", lat:37.7749, lon:-122.4194},
  {id: 'tyo', name:"Tokyo", region:"Kanto, JP", lat:35.6762, lon:139.6503},
  {id: 'lon', name:"London", region:"England, UK", lat:51.5074, lon:-0.1278},
  {id: 'nyc', name:"New York", region:"New York, US", lat:40.7128, lon:-74.0060},
];

const toXY =(lat,lon)=>({
  x:((lon+180)/360)*1000,
  y:((90-lat)/180)*500,
});

const CONTINENTS = [

  "M120,40 C90,55 68,90 92,140 C70,182 112,222 140,262 C162,232 190,208 202,180 C232,150 220,98 190,68 C168,48 140,30 120,40 Z",

  "M202,300 C182,342 170,400 190,452 C212,472 232,440 242,400 C252,360 232,320 202,300 Z",

  "M470,80 C450,100 460,132 480,142 C500,152 522,130 512,100 C505,84 486,74 470,80 Z",

  "M472,160 C440,202 452,282 482,342 C512,362 542,320 532,258 C526,218 500,180 472,160 Z",

  "M560,58 C520,100 540,162 582,202 C650,222 752,182 822,140 C862,100 830,58 780,48 C700,38 610,44 560,58 Z",

  "M800,378 C780,398 790,430 820,440 C850,446 872,420 862,394 C852,374 820,368 800,378 Z",

];

// function conditionFromCode(code){
//   if (code===0) return "Ясно";
//   if ([1,2,3].includes(code)) return "Облачно";
//   if ([45,48].includes(code)) return "Туман";
//   if ([51,53,55,61,63,65,80,81,82].includes(code)) return "Дождь";
//   if ([71,73,75,77].includes(code)) return "Снег";
//   if ([95,96,99].includes(code)) return "Гроза";
//   return "Облачно";
// }

function toMinutes(iso){
  const [h,m]=iso.slice(11,16).split(":").map(Number);
  return h*60+m;
}

function SunArc({daily, nowIso}){
  const rise=daily.sunrise && daily.sunrise[0];
  const set=daily.sunset && daily.sunset[0];
  const r=toMinutes(rise);
  const s=toMinutes(set);
  const now=nowIso ? toMinutes(nowIso):r;
  const isDay=now >= r && now <= s;
  const p=Math.min(1, Math.max(0,(now-r) / (s-r)));

  const cx=100, cy=90, R=78;
  const sx=cx-R * Math.cos(Math.PI * p);
  const sy=cy - R * Math.sin(Math.PI * p);
  const len=s-R;
  const label = {fontFamily:"var(--font-mono)", fontSize:9, fill:"var(--muted)"};

  return(
    <div className="sun">
      <svg viewBox="0 0 200 208" width="100%" height="108" role="img" aria-label='Восход и закат'>
        <line x1="10" y1={cy} x2="190" y2={cy} stroke="var(--line)"/>
        <path d={`M ${cx-R}, ${cy} A ${R}, ${R} 0 0 1 ${cx+R}, ${cy}`}
        fill="none" stroke="var(--line)" strokeWidth="1.5" strokeDasharray="4 4"/>
        {isDay && p>0 &&(
          <path d={`M ${cx-R}, ${cy} A ${R}, ${R} 0 0 1 ${sx}, ${sy}`}
          fill="none" stroke="var(--amber)" strokeWidth="2"/>
        )}

        <circle cx={sx} cy={sy} r="7" fill="var(--amber)" opacity={isDay ? 1:0.35}/>

        <text x={cx-R} y="104" textAnchor="middle" style={label}>{rise.slice(11,16)}</text>
        <text x={cx+R} y="104" textAnchor="middle" style={label}>{rise.slice(11,16)}</text>
      </svg>
      <p className="hint">
        Световой день: {Math.floor(len/60)} ч {len%60} мин{isDay? "" : " сейчас ночь"}
      </p>
    </div>
  )
}

function HourlyChart({hourly, unit}){
  const rows=hourly.time.slice(0,24).map((t,i)=>({
    hour:new Date(t).toLocaleTimeString("ru-RU", {hour:"2-digit"}),
    temp: +toUnit(hourly.temperature_2m[i], unit).toFixed(1),
  }));
  return(
    <ResponsiveContainer width="100%" height={140}>
      <LineChart data={rows} margin={{top:4, right:8, left:0, bottom:0}}>
        <CartesianGrid stroke="var(--line)" vertical={false}/>
        <XAxis dataKey="hour" stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={{stroke:"var(--line)"}} interval={3}/>
        <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} unit={"C"} width={34}/>
        <Tooltip contentStyle={{background:"var(--panel)", border:"1px solid var(--line)", fontFamily:"var(--font-mono)", fontSize:12}}/>
        <Line type="monotone" dataKey="temp" stroke="var(--amber)" strokeWidth={2} dot={false}/>
      </LineChart>
    </ResponsiveContainer>
  )
}


function iconTypeFromCode(code){
  if (code===0) return "sunny";
  if ([1,2,3].includes(code)) return "cloudy";
  if ([45,48].includes(code)) return "fog";
  if ([51,53,55,61,63,65,80,81,82].includes(code)) return "rain";
  if ([71,73,75,77].includes(code)) return "snow";
  if ([95,96,99].includes(code)) return "storm";
  return "cloudy";
}

function AnimatedIcon({type}){
  if(type==="sunny"){
    return(
      <svg width='64' height='64' viewBox='0 0 100 100'>
        <g className='icon-spin'>
          {Array.from({length:8}).map((_,i)=>(
            <rect key={i} x="48" y="6" width="4" height='14' rx='2' fill='var(--amber)' transform={`rotate(${i*45} 50 50)`}></rect>
          ))}
        </g>
        <circle cx="50" cy="50" r="20" fill="var(--amber)"/>
      </svg>
    )
  }
  if(type==="rain"){
    return(
      <svg width='64' height='64' viewBox='0 0 100 100'>
        <ellipse cx="52" cy="42" rx="27" ry="15" fill="var(--paper)"/>
        <ellipse cx="34" cy="38" rx="14" ry="11" fill="var(--paper)"/>
        <g className='icon-rain'>
          {[28,44,60,72].map((x,i)=>(
            <line key={i} x1={x} y1="62" x2={x-6} y2="86" stroke="var(--cyan)" strokeWidth="4" strokeLinecap='round' style={{animationDelay: `${i*0.15}s`}}/>
          ))}
        </g>
      </svg>
    )
  }
  return(
    <svg width="64" height='64' viewBox="0 0 100 100">
      <ellipse cx="52" cy="50" rx="28" ry="16" fill="var(--paper)" opacity={type==="fog"?0.55:1}/>
      <ellipse cx="34" cy="44" rx="15" ry="12" fill="var(--paper)" opacity={type==="fog"?0.55:1}/>
    </svg>
  )
}

function CitySearch({cities, onPick}){
  const [query, setQuery]=useState("");
  const [results,setResults]=useState([]);
  const [status,setStatus]=useState("idle");
  const customCount=cities.filter((c)=>c.custom).length;
  const full=customCount >= MAX_CUSTOM;

  const onMap=(r)=>
    cities.some((c)=> Math.abs(c.lat-r.lat)<0.5 &&
    Math.abs(c.lon-r.lon)<0.5);
    //nachat atsuda!!!
}

function DetailPanel({city,data,history, unit}){
  if(!city){
    return <p className='hint'>Кликните по городу на карте, чтобы узнать прогноз</p>;
  }
  if(!data){
    return <p className='hint'>Загружаем данные...</p>;
  }
  return(
    <div className='panel'>
      <div className='panel-head'>
        <h2>{city.name}</h2>
        <AnimatedIcon type={iconTypeFromCode(data.current_weather.weathercode)}/>
        <span className='temp'>{fmtTemp(data.current_weather.temperature, unit)}</span>
      </div>
      <p className='region'>{city.region}</p>
      <p className='cords'>
        {Math.abs(city.lat).toFixed(2)}C{city.lat>=0?"N":"S"} * {Math.abs(city.lon).toFixed(2)}C{city.lon>=0?"E":"W"}
      </p>
      <p className='condition'>{iconTypeFromCode(data.current_weather.weathercode)}</p>
      {data._fallback&& <p className='notice'>Демо-данные: реальный API недоступен</p>}
      <HourlyChart hourly={data.hourly} unit={unit}/>
      <WeeklyChart daily={data.daily} unit={unit}/>
      <SunArc daily={data.daily} nowIso={data.current_weather.time}/>
      <p className='hint'>История: 7 дней (с задержкой архива)</p>
      {history ? <HistoryChart history={history} unit={unit}/> : <p className='hint'>Загружаем историю...</p>}
    </div>
  )
}

function WeeklyChart({daily,unit}){
  const rows=daily.time.map((d,i)=>({
    day: new Date(d).toLocaleDateString("ru-RU", {weekday:"short"}),
    base: toUnit(daily.temperature_2m_min[i], unit),
    range: (daily.temperature_2m_max[i]-daily.temperature_2m_min[i])*(unit==="F"?9/5:1),
    min: +toUnit(daily.temperature_2m_min[i], unit).toFixed(1),
    max: +toUnit(daily.temperature_2m_max[i], unit).toFixed(1),
  }))
  return(
    <ResponsiveContainer width="100%" height ={150}>
      <BarChart data={rows} margin={{top:4,right:8, left:0, bottom:0}}>
        <CartesianGrid stroke="var(--line)" vertical={false}/>
        <XAxis dataKey="day" stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={{stroke:"var(--line)"}}/>
        <YAxis stroke="var(--muted)" fontSize={11} tickLine={false} axisLine={false} unit=" C" width={34}/>
        <Tooltip
          contentStyle={{background:"var(--panel)", border:"1px solid var(--line)", fontFamily:"var(--font-mono)", fontSize:12}}
          formatter={(value, name, props) => [`${props.payload.min}C - ${props.payload.max}C`, "диапазон"]}/>
        <Bar dataKey="base" stackId="r" fill="transparent"/>
        <Bar dataKey="range" stackId="r" fill="var(--amber)" radius={[3,3,3,3]}/>
      </BarChart>
    </ResponsiveContainer>
  )
}

const LAYERS=[
  {id:"temperature", label:"Tемпература"},
  {id:"precip", label:"Осадки"},
  {id:"clouds", label:"Облачность"},
];

function currentHourIndex(data){
  const now=data.current_weather.time;
  if (!now) return 0;
  const i=data.hourly.time.findIndex((t)=>t.startsWith(now.slice(0,13)));
  return i===-1?0:i;
}

function layerValue(layer,data){
    if(!data) return null;
    if(layer==="temperature") return data.current_weather.temperature;
    if(layer==="precip") return data.daily.precipitation_sum[0];
    return data.hourly.cloud_cover[currentHourIndex(data)];
  }

function layerLabel(layer,v, unit){
  if (v==null) return "...";
  if(layer==="temperature") return fmtTemp(v,unit);
  if(layer==="precip") return `${v}mm`;

  return `${Math.round(v)}%`;
}

function tempColor(t){
  const p=Math.min(1, Math.max(0,(t-2)/26));
  const cold=[79,169,201];
  const hot=[217,104,74];
  const mix=(i)=>Math.round(cold[i] + (hot[i] - cold[i]) * p);
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

function markerLook(layer,v){
  if(v==null) return {fill:"var(--muted)", opacity:1, halo:0};
  if(layer==="temperature") return {fill:tempColor(v), opacity:1, halo:0};
  if (layer==="precip") return {fill:"var(--cyan)", opacity:1, halo:Math.min(v*3, 24)};
  return {fill:"var(--paper)", opacity:0.25+0.75 * (v/100), halo:0};
}

function WorldMap({dataByCity, selectedId, onSelect, layer, unit}){
  return(
    <svg viewBox="0 0 1000 500" className='world-map' role="img" aria-label="World Map">
      <rect width="1000" height="500" fill="var(--panel)"/>
      {Array.from({length:9}).map((_,i)=>(
        <line key={"v"+i} x1={i*125} y1="0" x2={i*125} y2="500" stroke="var(--line)" opacity="0.35"/>
      ))}
      {Array.from({length:5}).map((_,i)=>(
        <line key={"h"+i} x1="0" y1={i*125} x2="1000" y2={i*125} stroke="var(--line)" opacity="0.35"/>
      ))}

      <line x1="500" y1="0" x2="500" y2="500" stroke="var(--line)" strokeWidth="1.5" opacity="0.55" />
      <line x1="0" y1="250" x2="1000" y2="250" stroke="var(--line)" strokeWidth="1.5" opacity="0.55" />

      {CONTINENTS.map((d,i)=>(
        <path key={i} d={d} fill="var(--land)" stroke="var(--land-line)" strokeWidth="1.5" />
      ))}

      {CITIES.map((city)=>{
        const{x,y}=toXY(city.lat, city.lon);
        const data=dataByCity[city.id];
        const active=selectedId===city.id;
        const value=layerValue(layer,data);
        const look = markerLook(layer,value);
        return(

        
      <g key={city.id} transform={`translate(${x}, ${y})`}
      onClick={()=>onSelect(city.id)}
      style={{cursor:"pointer"}}>
        {look.halo>0 && <circle r={10+look.halo} fill="var(--cyan)" opacity="0.2" pointerEvents="none"/>}
        <circle r={active ? 9:6.5} fill={look.fill} opacity={look.opacity} stroke="var(--paper)" strokeWidth="1.5"/>
        <text y="-14" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="15" fill="var(--paper)">
          {city.name}
        </text>
        {/* <text y="24" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="14" fill="var(--muted)">
          {data ? `${Math.round(data.current_weather.temperature)}C`: "..."}
        </text> */}
        <text y="24" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="14" fill="var(--muted)"> 
          {layerLabel(layer, value, unit)}{data && data._fallback ? " *" : ""} 
        </text>
      </g>
      );
      })}

    </svg>
  )
}

export default function App() {
  const coords=useMemo(()=>CITIES.map((c)=>({...c,...toXY(c.lat, c.lon) })), []);
  const [dataByCity, setDataByCity] = useState({});
  const [selectedId, setSelectedId] = useState(()=>{
    const saved=loadSaved("wx-city", null);
    return CITIES.some((c)=> c.id === saved)?saved:null
  });
  const[unit, setUnit] = useState(()=>{
    const saved = loadSaved("wx-unit", "C");
    return UNITS.includes(saved) ? saved : "C"
  });
  const [layer,setLayer]=useState("temperature");
  const [historyByCity, setHistoryByCity]=useState({});

  useEffect(()=>{save("wx-city", selectedId);}, [selectedId]);
  useEffect(()=>{save("wx-unit", unit);}, [unit]);

  useEffect(()=>{
    if(!selectedId || historyByCity[selectedId]) return;
    const city=CITIES.find((c)=> c.id===selectedId);
    fetchHistorical(city).then((h)=>
      setHistoryByCity((prev)=>({...prev, [selectedId]:h }))
    );
  }, [selectedId]);

  useEffect(()=>{
    Promise.all(CITIES.map((c)=>fetchForecast(c))).then((results)=>{
      const map={};
      CITIES.forEach((c,i)=>{map[c.id] = results[i];});
      setDataByCity(map);
    });
  }, []);

  const selectedCity=CITIES.find((c)=> c.id===selectedId);

  return (
    <>
    <div className="wx-app">
      <style>
        {`

        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap');

        :root {

          --void:#0B1220; --panel:#111A2C; --line:#28395C;

          --land:#1C2C4A; --land-line:#33487A;

          --paper:#EAEEF1; --muted:#7C8AA6; --amber:#E8A23A; --cyan:#4fa9c9;

          --font-display:'Space Grotesk',sans-serif; --font-mono:'IBM Plex Mono',monospace;

        }

        .wx-app{ background:var(--void); color:var(--paper); font-family:var(--font-display);

          min-height:100vh; padding:28px; box-sizing:border-box; }

        h1{ font-size:20px; margin:0 0 4px; }

        p{ margin:0 0 18px; color:var(--muted); font-family:var(--font-mono); font-size:12.5px; }

        .map-wrap{ border:1px solid var(--line); border-radius:6px; overflow:hidden; }.world-map{ width:100%; display:block; }

        .debug{ margin-top:16px; font-family:var(--font-mono); font-size:12px; color:var(--muted); }

        .debug table{ border-collapse:collapse; width:100%; max-width:480px; }

        .debug td,.debug th{ text-align:left; padding:4px 10px 4px 0; border-bottom:1px solid var(--line); }

        .icon-spin{
          transform-origin:50px 50px;
          animation:iconspin 18s linear infinite;
        }
        .icon-rain line{
          animation:iconfall 0.9s linear infinite;
        }
        
        .layers{
        display:flex;
        gap:6px;
        margin-bottom:10px;
        }

        .layer-btn{
        background:var(--panel);
        border:1px solid var(--line);
        color:var(--muted);
        font-family:var(--font-mono);
        font-size:12px;
        padding:6px 12px;
        border-radius:5px;
        cursor:pointer;
        }
        
        .layer-btn:hover{
        color:var(--paper);
        }

        .layer-btn.active{
        border-color:var(--amber);
        color:var(--amber);
        }
        
        .hint{
        margin-top:10px;
        font-family:var(--font-mono);
        font-size:13px;
        color:var(--muted);
        }

        .panel{
        margin-top:14px;
        border:1px solid var(--line);
        border-radius:6px;
        padding:16px 18px;
        }

        .panel-head{
        display:flex;
        justify-content:space-between;
        align-items:center;
        gap:10px;
        }

        .panel-head h2{
        margin:0;
        font-size:18px;
        flex:1;
        }

        .panel-head .temp{
        font-family:var(--font-mono);
        font-size:28px;
        color:var(--amber);
        }

        .units{
        margin-left:auto; 
        display: flex;
        gap:6px;
        }

        @keyframes iconspin{
          to{transform:rotate(360deg);}
        }
        @keyframes iconfall{
          0% {opacity:0; transform:translateY(-6px);}
          20% {opacity:1;}
          100% {opacity:0; transform:translateY(16px);}
        }
        @media (prefers-reduced-motion:reduce){
          .icon-spin, .icon-rain line{animation:none !important;}
        }

      `}
      </style>
      <h1> Шаг 2: Живые данные с Open-Meteo</h1>
      <p> три параллельных запроса -- текущая температура на карте</p>

      <div className='layers'>
        {LAYERS.map((l)=>(
          <button key={l.id} className={`layer-btn ${layer===l.id ? "active":""}`} onClick={()=>setLayer(l.id)}>
            {l.label}
          </button>
        ))}
        <div className='units'>
          {UNITS.map((u)=>(
            <button key={u} className={`layer-btn ${unit===u ? "active" : ""}`} onClick={()=>setUnit(u)}>
               °{u}
            </button>
          ))}
        </div>
      </div>

      <div className="map-wrap">
        <WorldMap dataByCity={dataByCity} selectedId={selectedId} onSelect={setSelectedId} layer={layer} unit={unit}/>
      </div>
      <DetailPanel city={selectedCity} data={selectedId ? dataByCity[selectedId]:null} history={selectedId ? historyByCity[selectedId]:null} unit={unit} />
      <p className='mono' style={{marginTop:10}}>
        {selectedId ? `Выбран: ${CITIES.find((c)=>c.id===selectedId).name}` : "Кликните по городу на карте"}
      </p>
      <div className="debug">
        <table>
          <thead>
            <tr><th>Город</th><th>lat,lon</th><th>x,y на карте</th></tr>
          </thead>
          <tbody>
            {coords.map((c)=>(
              <tr key={c.id}>
                <td>{c.name}</td>
                <td>{c.lat.toFixed(2)}, {c.lon.toFixed(2)}</td>
                <td>{c.x.toFixed(0)}, {c.y.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
    </>
  )
}