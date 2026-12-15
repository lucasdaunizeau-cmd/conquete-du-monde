/* =========================================================
   CONQUÊTE DU MONDE — Géographie (villes, relief, climats, fleuves)
   ========================================================= */
'use strict';
const CQ = window.CQ = {};

/* Grille du monde : 3 cases par degré, de 80° N à 56° S */
CQ.MAP = { LON0: -180, LON1: 180, LAT0: -56, LAT1: 80, T: 3 };

/* 88 villes de départ [id, nom, lon, lat, pays] */
CQ.CITIES = [
  ['paris', 'Paris', 2.35, 48.86, 'France'], ['londres', 'Londres', -0.13, 51.5, 'Royaume-Uni'], ['madrid', 'Madrid', -3.7, 40.42, 'Espagne'],
  ['rome', 'Rome', 12.5, 41.9, 'Italie'], ['berlin', 'Berlin', 13.4, 52.52, 'Allemagne'], ['varsovie', 'Varsovie', 21.0, 52.23, 'Pologne'],
  ['kiev', 'Kiev', 30.52, 50.45, 'Ukraine'], ['moscou', 'Moscou', 37.62, 55.75, 'Russie'], ['petersbourg', 'Saint-Pétersbourg', 30.3, 59.94, 'Russie'],
  ['istanbul', 'Istanbul', 28.98, 41.01, 'Turquie'], ['stockholm', 'Stockholm', 18.07, 59.33, 'Suède'], ['athenes', 'Athènes', 23.73, 37.98, 'Grèce'],
  ['lisbonne', 'Lisbonne', -9.14, 38.72, 'Portugal'], ['vienne', 'Vienne', 16.37, 48.21, 'Autriche'],
  ['caire', 'Le Caire', 31.24, 30.04, 'Égypte'], ['lagos', 'Lagos', 3.38, 6.52, 'Nigeria'], ['kinshasa', 'Kinshasa', 15.27, -4.44, 'RD Congo'],
  ['johannesburg', 'Johannesburg', 28.05, -26.2, 'Afrique du Sud'], ['nairobi', 'Nairobi', 36.82, -1.29, 'Kenya'], ['casablanca', 'Casablanca', -7.59, 33.57, 'Maroc'],
  ['alger', 'Alger', 3.06, 36.75, 'Algérie'], ['dakar', 'Dakar', -17.45, 14.7, 'Sénégal'], ['addis', 'Addis-Abeba', 38.75, 9.03, 'Éthiopie'],
  ['khartoum', 'Khartoum', 32.56, 15.5, 'Soudan'], ['luanda', 'Luanda', 13.23, -8.84, 'Angola'], ['abidjan', 'Abidjan', -4.01, 5.36, 'Côte d\'Ivoire'],
  ['antananarivo', 'Antananarivo', 47.52, -18.88, 'Madagascar'], ['tripoli', 'Tripoli', 13.19, 32.89, 'Libye'],
  ['riyad', 'Riyad', 46.72, 24.69, 'Arabie saoudite'], ['teheran', 'Téhéran', 51.39, 35.69, 'Iran'], ['bagdad', 'Bagdad', 44.37, 33.31, 'Irak'],
  ['karachi', 'Karachi', 67.0, 24.86, 'Pakistan'], ['kaboul', 'Kaboul', 69.18, 34.53, 'Afghanistan'], ['tachkent', 'Tachkent', 69.24, 41.3, 'Ouzbékistan'],
  ['astana', 'Astana', 71.45, 51.17, 'Kazakhstan'],
  ['delhi', 'Delhi', 77.21, 28.61, 'Inde'], ['mumbai', 'Mumbai', 72.88, 19.08, 'Inde'], ['calcutta', 'Calcutta', 88.36, 22.57, 'Inde'], ['chennai', 'Chennai', 80.27, 13.08, 'Inde'],
  ['pekin', 'Pékin', 116.4, 39.9, 'Chine'], ['shanghai', 'Shanghai', 121.47, 31.23, 'Chine'], ['canton', 'Canton', 113.26, 23.13, 'Chine'],
  ['chengdu', 'Chengdu', 104.07, 30.57, 'Chine'], ['urumqi', 'Ürümqi', 87.62, 43.83, 'Chine'], ['lhassa', 'Lhassa', 91.11, 29.65, 'Chine'],
  ['harbin', 'Harbin', 126.53, 45.8, 'Chine'], ['seoul', 'Séoul', 126.98, 37.57, 'Corée du Sud'], ['tokyo', 'Tokyo', 139.69, 35.69, 'Japon'],
  ['oulan', 'Oulan-Bator', 106.92, 47.89, 'Mongolie'],
  ['bangkok', 'Bangkok', 100.5, 13.76, 'Thaïlande'], ['hanoi', 'Hanoï', 105.85, 21.03, 'Viêt Nam'], ['manille', 'Manille', 120.98, 14.6, 'Philippines'],
  ['jakarta', 'Jakarta', 106.85, -6.21, 'Indonésie'], ['singapour', 'Singapour', 103.82, 1.35, 'Singapour'], ['rangoun', 'Rangoun', 96.16, 16.84, 'Birmanie'],
  ['novossibirsk', 'Novossibirsk', 82.93, 55.03, 'Russie'], ['iekaterinbourg', 'Iekaterinbourg', 60.6, 56.84, 'Russie'], ['irkoutsk', 'Irkoutsk', 104.3, 52.29, 'Russie'],
  ['iakoutsk', 'Iakoutsk', 129.73, 62.03, 'Russie'], ['vladivostok', 'Vladivostok', 131.89, 43.12, 'Russie'],
  ['sydney', 'Sydney', 151.21, -33.87, 'Australie'], ['perth', 'Perth', 115.86, -31.95, 'Australie'], ['darwin', 'Darwin', 130.84, -12.46, 'Australie'],
  ['adelaide', 'Adélaïde', 138.6, -34.93, 'Australie'], ['auckland', 'Auckland', 174.76, -36.85, 'Nouvelle-Zélande'],
  ['newyork', 'New York', -74.0, 40.71, 'États-Unis'], ['losangeles', 'Los Angeles', -118.24, 34.05, 'États-Unis'], ['chicago', 'Chicago', -87.63, 41.88, 'États-Unis'],
  ['houston', 'Houston', -95.37, 29.76, 'États-Unis'], ['miami', 'Miami', -80.19, 25.76, 'États-Unis'], ['denver', 'Denver', -104.99, 39.74, 'États-Unis'],
  ['mexico', 'Mexico', -99.13, 19.43, 'Mexique'], ['toronto', 'Toronto', -79.38, 43.65, 'Canada'], ['vancouver', 'Vancouver', -123.12, 49.28, 'Canada'],
  ['winnipeg', 'Winnipeg', -97.14, 49.9, 'Canada'], ['anchorage', 'Anchorage', -149.9, 61.22, 'États-Unis'], ['nuuk', 'Nuuk', -51.72, 64.18, 'Groenland'],
  ['havane', 'La Havane', -82.37, 23.11, 'Cuba'],
  ['bogota', 'Bogota', -74.07, 4.71, 'Colombie'], ['lima', 'Lima', -77.04, -12.05, 'Pérou'], ['saopaulo', 'São Paulo', -46.63, -23.55, 'Brésil'],
  ['buenosaires', 'Buenos Aires', -58.38, -34.6, 'Argentine'], ['santiago', 'Santiago', -70.67, -33.45, 'Chili'], ['caracas', 'Caracas', -66.9, 10.48, 'Venezuela'],
  ['manaus', 'Manaus', -60.02, -3.12, 'Brésil'], ['recife', 'Recife', -34.88, -8.05, 'Brésil'], ['lapaz', 'La Paz', -68.15, -16.5, 'Bolivie'], ['panama', 'Panama', -79.52, 8.98, 'Panama']
].map(([id, name, lon, lat, land]) => ({ id, name, lon, lat, land }));

/* Chaînes de montagnes : points (lon, lat), hauteur 0–1, largeur en degrés */
CQ.RANGES = [
  [[[73,35],[77,33.5],[81,30],[85,28],[89,27.8],[93,28.5],[96,29]], 1.0, 1.4],
  [[[79,33.5],[86,32.5],[92,32.5],[97,33]], 0.72, 3.2],
  [[[66,35],[70,36.5],[74,37.5],[77,36]], 0.9, 1.2],
  [[[70,41.5],[76,42],[82,43],[88,43.5]], 0.75, 1.2],
  [[[78,36.2],[85,36],[94,36]], 0.72, 1.1],
  [[[86,50],[90,49],[95,47]], 0.6, 1.2],
  [[[95,47],[105,46],[112,44]], 0.38, 3],
  [[[98,26],[99,18],[99,12]], 0.45, 1.2],
  [[[-78,8],[-77,3],[-78,-2],[-77,-8],[-75,-13],[-70,-17],[-68,-23],[-69,-30],[-70,-36],[-71,-42],[-73,-48],[-73,-52]], 0.95, 1.5],
  [[[-152,62],[-140,60],[-128,56],[-120,50],[-114,45],[-108,40],[-106,35],[-104,30]], 0.75, 2.4],
  [[[-122,48],[-121.5,42],[-119,37]], 0.55, 1],
  [[[-106,28],[-103,22],[-98,18],[-93,16]], 0.55, 1.5],
  [[[-84,34],[-80,37],[-77,40],[-73,43],[-69,46]], 0.35, 1.4],
  [[[5.8,44],[7,46],[10,46.5],[14,47]], 0.85, 0.8],
  [[[-1.5,43],[2.5,42.5]], 0.7, 0.5],
  [[[18,49.3],[22,49],[25,47.5],[25.5,45.5],[22.5,45]], 0.45, 0.9],
  [[[37,44],[43,43],[48,41.5]], 0.8, 0.9],
  [[[44,37],[48,33],[53,30],[57,28]], 0.6, 1.5],
  [[[49,37],[53,36],[58,37]], 0.6, 0.8],
  [[[30,39],[35,39],[40,39]], 0.42, 2],
  [[[-9,30],[-5,32],[0,34],[6,35.5],[9,36]], 0.6, 1.2],
  [[[37,14],[38.5,9],[39,6]], 0.65, 2.5],
  [[[36,-1],[35,-6],[34,-10],[33,-14]], 0.45, 1.8],
  [[[27,-31],[29.5,-29],[31,-26]], 0.45, 1.2],
  [[[59,48],[59,55],[60,60],[61,65],[64,68]], 0.4, 1.2],
  [[[6,59],[9,62],[13,65],[17,68],[20,69.5]], 0.55, 1.6],
  [[[146,-38],[150,-33],[152,-28],[146,-18],[145,-15]], 0.35, 1.5],
  [[[130,62],[140,65],[150,63],[160,60]], 0.5, 3],
  [[[158,52],[160,56],[162,58]], 0.6, 1],
  [[[136,35],[138,36.5],[140,39],[141,42]], 0.5, 0.8],
  [[[134,-4],[140,-5],[146,-6.5]], 0.7, 1.2],
  [[[-50,-15],[-45,-20],[-42,-22]], 0.3, 3],
  [[[8.5,44.4],[11.5,43.9],[13.4,42.5],[15.3,40.8],[16.2,39.4]], 0.5, 0.6],
  [[[-6,43],[-3,43]], 0.55, 0.5],
  [[[114,2],[116,4.5]], 0.45, 1],
  [[[102,0],[100,2],[98,4]], 0.45, 0.8],
  [[[170,-44],[167,-46]], 0.65, 0.8],
  [[[-130,58],[-125,63],[-135,65]], 0.45, 2.5]
];

/* Zones sèches (déserts) : centre lon, lat, rayons */
CQ.DESERTS = [
  [8, 23, 23, 8], [46, 23, 10, 8], [62, 30, 9, 5], [62, 42, 9, 4], [92, 41, 15, 5], [132, -25, 14, 8],
  [19, -23, 6, 5], [-70, -22, 2, 6], [-112, 34, 6, 5], [-68, -44, 4, 6], [73, 27, 3, 2.5], [45, 13, 6, 4]
];
/* Forêts tropicales humides */
CQ.JUNGLES = [[-62, -4, 14, 9], [22, 0, 12, 6], [110, 2, 15, 8], [-85, 12, 6, 6], [98, 16, 6, 6]];

CQ.RIVERS = [
  [[-73,-4.5],[-70,-4],[-65,-3.5],[-60,-3.2],[-55,-2.3],[-51,-1],[-50,0]],
  [[33,0],[32.5,4],[31.5,9.5],[32.5,15.6],[33.5,18],[31,22],[32.8,25.5],[31.2,30],[31,31.5]],
  [[-95,47],[-91.5,44],[-90.5,41],[-90,38.5],[-89.5,35],[-91,32],[-90,29.2]],
  [[-111,47],[-104,47.5],[-100,46.5],[-97,42.5],[-94.5,39],[-90.2,38.8]],
  [[91,34],[97,32],[100,27.5],[104,29],[108,30.5],[112,30.3],[116,30],[121,31.5]],
  [[96,35],[103,36],[106,39],[110,40.5],[111,37],[110.5,34.6],[114,35],[118.5,37.7]],
  [[78,30],[80,27],[83,25.5],[86,25.3],[88,24],[90,22.5]],
  [[80,32.5],[77,34.8],[74,35.5],[72,33],[71,30],[68.5,26],[67.5,24]],
  [[26,-8],[25.5,-2],[23,1.5],[19,1.5],[17,-1],[15.5,-4.2],[12.5,-6]],
  [[-10.5,10],[-8,12.5],[-4,14.5],[-1,16.5],[2,13],[5.5,11],[6.7,7.8],[6.2,4.3]],
  [[8.5,48],[12,48.8],[16.5,48.2],[19,47.5],[19,45],[22.5,44.5],[26,44],[28,45],[29.6,45.2]],
  [[33,57],[38,57.5],[44,56.3],[49,55.8],[48.5,53],[46,50],[45,48.2],[47.8,46.3]],
  [[86,52],[82.5,54],[80,57],[76,61],[69,61],[66,64],[66.5,66.5]],
  [[92,52],[92.5,56],[89.5,60],[87,64],[86.5,69],[82,71.5]],
  [[106,54],[108,58],[118,60.5],[124,61.5],[129.7,62],[127,67],[127,72.5]],
  [[94,33],[98,30],[100,24],[101,20],[104,17.5],[105.8,15],[106,11],[106.7,10]],
  [[148,-36],[144,-35.5],[142,-34.2],[140,-34],[139.3,-35.5]],
  [[-47,-19],[-51,-21],[-54,-24],[-57,-27.5],[-59,-31],[-58.5,-34]],
  [[-79,43.5],[-76,44.2],[-73.5,45.5],[-71,46.8],[-68,48.6]],
  [[-117,61],[-121,62],[-124,64.5],[-128,67],[-134,68.5]],
  [[24,-15],[25.8,-17.9],[29,-16],[32,-15.6],[35,-17.5],[36.3,-18.8]],
  [[38.5,38],[40,36.5],[43,34],[45,32],[47.5,30.5]],
  [[4.2,44.8],[4.07,46.03],[2.9,47.4],[1.9,47.9],[0.0,47.25],[-2.15,47.27]],
  [[6.15,46.2],[4.82,45.72],[4.8,43.95],[4.7,43.4]]
];

/* Noms des bots */
(function () {
  const T = ['Général', 'Maréchal', 'Amiral', 'Colonel', 'Commandant', 'Capitaine', 'Baron', 'Comte', 'Duc', 'Générale', 'Maréchale', 'Colonelle', 'Comtesse', 'Duchesse', 'Baronne'];
  const S = ['Moreau', 'Dubois', 'Tanaka', 'Ivanov', 'Okafor', 'Silva', 'Chen', 'Kowalski', 'Haddad', 'Nakamura', 'Petrov', 'Mendes', 'Okonkwo', 'Rossi', 'Schmidt', 'Novak',
    'Diallo', 'Kim', 'Singh', 'Sato', 'Herrera', 'Castillo', 'Mbeki', 'Yilmaz', 'Larsen', 'Andersen', 'Wang', 'Nguyen', 'Khan', 'Rahman', 'Bianchi', 'Fischer', 'Popescu',
    'Horvat', 'Kaya', 'Morales', 'Ortega', 'Kariuki', 'Mensah', 'Traoré', 'Ahmadi', 'Zhang', 'Park', 'Suzuki', 'Volkov', 'Lindqvist', 'Costa', 'Ferreira', 'Navarro',
    'Lefèvre', 'Girard', 'Fontaine', 'Mercier', 'Chevalier', 'Le Goff', 'Kervella', 'Valmont', 'Rohan', 'Aubigny', 'Castellane', 'Orsini', 'Colonna', 'Mendoza',
    'Alvarez', 'Banda', 'Phiri', 'Abebe', 'Tesfaye', 'Bakr', 'Saleh', 'Farouk', 'Moreno', 'Ramos', 'Vega', 'Quispe', 'Mamani', 'Torres', 'Reyes', 'Cruz', 'O\'Brien',
    'MacLeod', 'Walker', 'Harris', 'Tremblay', 'Gagnon', 'Johansson', 'Nieminen', 'Kovač'];
  const out = [];
  for (let i = 0; i < S.length; i++) out.push(T[(i * 7) % T.length] + ' ' + S[i]);
  CQ.BOT_NAMES = out;
})();
CQ.LABEL_UP = ['londres', 'istanbul', 'toronto', 'canton'];
