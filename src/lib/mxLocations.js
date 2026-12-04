// Catálogo geográfico de México para DataForSEO y mapas municipales:
//   · Las 32 entidades federativas con sus alias en inglés/español (Google Ads / Google Trends).
//   · Más de 240 municipios, alcaldías y ciudades principales con coordenadas (lat, lng) reales
//     para ubicarlos en el mapa SVG y consultarlos incluso antes de descargar el catálogo vivo.
//   · Funciones para cruzar nombres devueltos por DataForSEO con códigos ISO 3166-2 (MX-JAL, etc.).

import { STATES } from './states.js'

export const MEXICO_LOCATION_CODE = 2484

export const normLocKey = (s = '') =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// Alias oficiales con los que Google Ads / DataForSEO nombra a cada entidad en `location_name`.
export const STATE_ALIASES = {
  'MX-AGU': ['Aguascalientes'],
  'MX-BCN': ['Baja California', 'Baja California Norte'],
  'MX-BCS': ['Baja California Sur'],
  'MX-CAM': ['Campeche'],
  'MX-CHP': ['Chiapas'],
  'MX-CHH': ['Chihuahua'],
  'MX-DIF': ['Ciudad de Mexico', 'Mexico City', 'Distrito Federal', 'Federal District', 'CDMX'],
  'MX-COA': ['Coahuila', 'Coahuila de Zaragoza'],
  'MX-COL': ['Colima'],
  'MX-DUR': ['Durango'],
  'MX-MEX': ['Estado de Mexico', 'State of Mexico', 'Mexico State', 'Edomex'],
  'MX-GUA': ['Guanajuato'],
  'MX-GRO': ['Guerrero'],
  'MX-HID': ['Hidalgo'],
  'MX-JAL': ['Jalisco'],
  'MX-MIC': ['Michoacan', 'Michoacan de Ocampo'],
  'MX-MOR': ['Morelos'],
  'MX-NAY': ['Nayarit'],
  'MX-NLE': ['Nuevo Leon'],
  'MX-OAX': ['Oaxaca'],
  'MX-PUE': ['Puebla'],
  'MX-QUE': ['Queretaro', 'Queretaro de Arteaga'],
  'MX-ROO': ['Quintana Roo'],
  'MX-SLP': ['San Luis Potosi'],
  'MX-SIN': ['Sinaloa'],
  'MX-SON': ['Sonora'],
  'MX-TAB': ['Tabasco'],
  'MX-TAM': ['Tamaulipas'],
  'MX-TLA': ['Tlaxcala'],
  'MX-VER': ['Veracruz', 'Veracruz de Ignacio de la Llave', 'Veracruz-Llave'],
  'MX-YUC': ['Yucatan'],
  'MX-ZAC': ['Zacatecas'],
}

// Nombre jerárquico estándar que acepta DataForSEO (`location_name`) para cada estado.
export const STATE_DFS_NAME = {
  'MX-AGU': 'Aguascalientes,Mexico',
  'MX-BCN': 'Baja California,Mexico',
  'MX-BCS': 'Baja California Sur,Mexico',
  'MX-CAM': 'Campeche,Mexico',
  'MX-CHP': 'Chiapas,Mexico',
  'MX-CHH': 'Chihuahua,Mexico',
  'MX-DIF': 'Mexico City,Mexico',
  'MX-COA': 'Coahuila,Mexico',
  'MX-COL': 'Colima,Mexico',
  'MX-DUR': 'Durango,Mexico',
  'MX-MEX': 'State of Mexico,Mexico',
  'MX-GUA': 'Guanajuato,Mexico',
  'MX-GRO': 'Guerrero,Mexico',
  'MX-HID': 'Hidalgo,Mexico',
  'MX-JAL': 'Jalisco,Mexico',
  'MX-MIC': 'Michoacan,Mexico',
  'MX-MOR': 'Morelos,Mexico',
  'MX-NAY': 'Nayarit,Mexico',
  'MX-NLE': 'Nuevo Leon,Mexico',
  'MX-OAX': 'Oaxaca,Mexico',
  'MX-PUE': 'Puebla,Mexico',
  'MX-QUE': 'Queretaro,Mexico',
  'MX-ROO': 'Quintana Roo,Mexico',
  'MX-SLP': 'San Luis Potosi,Mexico',
  'MX-SIN': 'Sinaloa,Mexico',
  'MX-SON': 'Sonora,Mexico',
  'MX-TAB': 'Tabasco,Mexico',
  'MX-TAM': 'Tamaulipas,Mexico',
  'MX-TLA': 'Tlaxcala,Mexico',
  'MX-VER': 'Veracruz,Mexico',
  'MX-YUC': 'Yucatan,Mexico',
  'MX-ZAC': 'Zacatecas,Mexico',
}

// Municipios, alcaldías y ciudades principales por estado: [nombre, queryName, lat, lng]
const RAW_MUNICIPALITIES = {
  'MX-AGU': [
    ['Aguascalientes', 'Aguascalientes', 21.8853, -102.2916],
    ['Jesús María', 'Jesus Maria', 21.9619, -102.3436],
    ['Calvillo', 'Calvillo', 21.8469, -102.7186],
    ['Rincón de Romos', 'Rincon de Romos', 22.2289, -102.3225],
    ['Pabellón de Arteaga', 'Pabellon de Arteaga', 22.1486, -102.2764],
    ['San Francisco de los Romo', 'San Francisco de los Romo', 22.0747, -102.2708],
  ],
  'MX-BCN': [
    ['Tijuana', 'Tijuana', 32.5149, -117.0382],
    ['Mexicali', 'Mexicali', 32.6245, -115.4523],
    ['Ensenada', 'Ensenada', 31.8667, -116.5964],
    ['Playas de Rosarito', 'Rosarito', 32.3661, -117.0618],
    ['Tecate', 'Tecate', 32.5728, -116.6254],
    ['San Quintín', 'San Quintin', 30.5608, -115.9417],
  ],
  'MX-BCS': [
    ['La Paz', 'La Paz', 24.1426, -110.3128],
    ['Cabo San Lucas', 'Cabo San Lucas', 22.8905, -109.9167],
    ['San José del Cabo', 'San Jose del Cabo', 23.0622, -109.6954],
    ['Ciudad Constitución (Comondú)', 'Ciudad Constitucion', 25.0322, -111.6703],
    ['Loreto', 'Loreto', 26.0118, -111.3489],
    ['Santa Rosalía (Mulegé)', 'Santa Rosalia', 27.3392, -112.2672],
  ],
  'MX-CAM': [
    ['San Francisco de Campeche', 'Campeche', 19.8301, -90.5349],
    ['Ciudad del Carmen', 'Ciudad del Carmen', 18.6514, -91.8322],
    ['Champotón', 'Champoton', 19.3556, -90.7236],
    ['Escárcega', 'Escarcega', 18.6089, -90.7453],
    ['Calkiní', 'Calkini', 20.3714, -90.0508],
    ['Candelaria', 'Candelaria', 18.1864, -91.0419],
  ],
  'MX-CHP': [
    ['Tuxtla Gutiérrez', 'Tuxtla Gutierrez', 16.7516, -93.1029],
    ['Tapachula', 'Tapachula', 14.9039, -92.2575],
    ['San Cristóbal de las Casas', 'San Cristobal de las Casas', 16.737, -92.6376],
    ['Comitán de Domínguez', 'Comitan de Dominguez', 16.2548, -92.1336],
    ['Palenque', 'Palenque', 17.5092, -91.9825],
    ['Chiapa de Corzo', 'Chiapa de Corzo', 16.7069, -93.0169],
    ['Ocosingo', 'Ocosingo', 16.9064, -92.0942],
    ['Tonalá', 'Tonala', 16.0908, -93.7528],
  ],
  'MX-CHH': [
    ['Chihuahua', 'Chihuahua', 28.633, -106.0691],
    ['Ciudad Juárez', 'Ciudad Juarez', 31.6904, -106.4245],
    ['Cuauhtémoc', 'Cuauhtemoc', 28.405, -106.8661],
    ['Delicias', 'Delicias', 28.1931, -105.4711],
    ['Hidalgo del Parral', 'Hidalgo del Parral', 26.9322, -105.6664],
    ['Nuevo Casas Grandes', 'Nuevo Casas Grandes', 30.4158, -107.9122],
    ['Camargo', 'Camargo', 27.6869, -105.1717],
  ],
  'MX-DIF': [
    ['Ciudad de México (Toda la CDMX)', 'Mexico City', 19.4326, -99.1332],
    ['Iztapalapa', 'Iztapalapa', 19.3553, -99.0622],
    ['Gustavo A. Madero', 'Gustavo A. Madero', 19.4829, -99.1135],
    ['Álvaro Obregón', 'Alvaro Obregon', 19.3587, -99.2033],
    ['Tlalpan', 'Tlalpan', 19.2883, -99.1672],
    ['Coyoacán', 'Coyoacan', 19.3467, -99.1617],
    ['Cuauhtémoc', 'Cuauhtemoc', 19.4319, -99.149],
    ['Benito Juárez', 'Benito Juarez', 19.3719, -99.1578],
    ['Miguel Hidalgo', 'Miguel Hidalgo', 19.4328, -99.2036],
    ['Venustiano Carranza', 'Venustiano Carranza', 19.4239, -99.1072],
    ['Azcapotzalco', 'Azcapotzalco', 19.4869, -99.1836],
    ['Iztacalco', 'Iztacalco', 19.3953, -99.0975],
    ['Xochimilco', 'Xochimilco', 19.2572, -99.1031],
    ['Tláhuac', 'Tlahuac', 19.2869, -99.0039],
    ['Cuajimalpa de Morelos', 'Cuajimalpa', 19.3558, -99.2994],
  ],
  'MX-COA': [
    ['Saltillo', 'Saltillo', 25.4267, -100.9954],
    ['Torreón', 'Torreon', 25.5428, -103.4068],
    ['Monclova', 'Monclova', 26.907, -101.4205],
    ['Piedras Negras', 'Piedras Negras', 28.7001, -100.5235],
    ['Ciudad Acuña', 'Ciudad Acuna', 29.3242, -100.9317],
    ['Ramos Arizpe', 'Ramos Arizpe', 25.54, -100.95],
    ['Sabinas', 'Sabinas', 27.8528, -101.1194],
  ],
  'MX-COL': [
    ['Colima', 'Colima', 19.2452, -103.7241],
    ['Manzanillo', 'Manzanillo', 19.0522, -104.3158],
    ['Tecomán', 'Tecoman', 18.9136, -103.8753],
    ['Villa de Álvarez', 'Villa de Alvarez', 19.2672, -103.7378],
    ['Comala', 'Comala', 19.3239, -103.7594],
  ],
  'MX-DUR': [
    ['Durango', 'Durango', 24.0277, -104.6532],
    ['Gómez Palacio', 'Gomez Palacio', 25.5698, -103.4958],
    ['Lerdo', 'Lerdo', 25.5369, -103.5247],
    ['Santiago Papasquiaro', 'Santiago Papasquiaro', 25.0442, -105.4192],
    ['Guadalupe Victoria', 'Guadalupe Victoria', 24.4447, -104.1219],
  ],
  'MX-MEX': [
    ['Ecatepec de Morelos', 'Ecatepec de Morelos', 19.6019, -99.0507],
    ['Toluca', 'Toluca', 19.2826, -99.6557],
    ['Naucalpan de Juárez', 'Naucalpan de Juarez', 19.4785, -99.2396],
    ['Ciudad Nezahualcóyotl', 'Nezahualcoyotl', 19.4006, -99.0148],
    ['Tlalnepantla de Baz', 'Tlalnepantla', 19.5367, -99.1948],
    ['Chimalhuacán', 'Chimalhuacan', 19.4194, -98.9539],
    ['Cuautitlán Izcalli', 'Cuautitlan Izcalli', 19.6469, -99.2117],
    ['Atizapán de Zaragoza', 'Ciudad Lopez Mateos', 19.5569, -99.2508],
    ['Tultitlán', 'Tultitlan', 19.645, -99.1694],
    ['Ixtapaluca', 'Ixtapaluca', 19.3186, -98.8822],
    ['Tecámac', 'Tecamac', 19.7128, -98.9689],
    ['Nicolás Romero', 'Nicolas Romero', 19.6264, -99.3144],
    ['Chalco', 'Chalco', 19.2647, -98.8975],
    ['Metepec', 'Metepec', 19.2519, -99.6047],
    ['Huixquilucan', 'Huixquilucan', 19.3619, -99.3503],
    ['Texcoco', 'Texcoco', 19.5119, -98.8831],
    ['Coacalco', 'Coacalco', 19.6317, -99.1031],
  ],
  'MX-GUA': [
    ['León', 'Leon', 21.125, -101.686],
    ['Irapuato', 'Irapuato', 20.6767, -101.3563],
    ['Celaya', 'Celaya', 20.5235, -100.8157],
    ['Salamanca', 'Salamanca', 20.5739, -101.1958],
    ['Guanajuato', 'Guanajuato', 21.019, -101.2574],
    ['San Miguel de Allende', 'San Miguel de Allende', 20.9144, -100.7452],
    ['Silao', 'Silao', 20.9436, -101.4269],
    ['Dolores Hidalgo', 'Dolores Hidalgo', 21.1561, -100.9319],
    ['San Francisco del Rincón', 'San Francisco del Rincon', 21.0189, -101.8558],
  ],
  'MX-GRO': [
    ['Acapulco de Juárez', 'Acapulco', 16.8531, -99.8237],
    ['Chilpancingo de los Bravo', 'Chilpancingo', 17.5506, -99.5058],
    ['Iguala de la Independencia', 'Iguala', 18.3444, -99.5394],
    ['Zihuatanejo', 'Zihuatanejo', 17.6417, -101.5519],
    ['Taxco de Alarcón', 'Taxco', 18.5564, -99.605],
    ['Tlapa de Comonfort', 'Tlapa', 17.5458, -98.5769],
  ],
  'MX-HID': [
    ['Pachuca de Soto', 'Pachuca', 20.1011, -98.7591],
    ['Tulancingo de Bravo', 'Tulancingo', 20.0833, -98.3667],
    ['Mineral de la Reforma', 'Mineral de la Reforma', 20.0725, -98.6961],
    ['Tizayuca', 'Tizayuca', 19.8406, -98.9803],
    ['Tula de Allende', 'Tula de Allende', 20.0528, -99.3422],
    ['Huejutla de Reyes', 'Huejutla de Reyes', 21.14, -98.4194],
    ['Tepeji del Río', 'Tepeji del Rio', 19.9053, -99.3417],
  ],
  'MX-JAL': [
    ['Guadalajara', 'Guadalajara', 20.6597, -103.3496],
    ['Zapopan', 'Zapopan', 20.7214, -103.3918],
    ['San Pedro Tlaquepaque', 'Tlaquepaque', 20.6409, -103.3115],
    ['Tonalá', 'Tonala', 20.6244, -103.2419],
    ['Tlajomulco de Zúñiga', 'Tlajomulco de Zuniga', 20.4739, -103.4469],
    ['Puerto Vallarta', 'Puerto Vallarta', 20.6534, -105.2253],
    ['Lagos de Moreno', 'Lagos de Moreno', 21.3558, -101.9331],
    ['Tepatitlán de Morelos', 'Tepatitlan de Morelos', 20.8169, -102.7639],
    ['Ciudad Guzmán (Zapotlán)', 'Ciudad Guzman', 19.7047, -103.4617],
    ['El Salto', 'El Salto', 20.5189, -103.1817],
    ['Ocotlán', 'Ocotlan', 20.3547, -102.7736],
  ],
  'MX-MIC': [
    ['Morelia', 'Morelia', 19.706, -101.195],
    ['Uruapan', 'Uruapan', 19.4208, -102.0628],
    ['Zamora', 'Zamora', 19.9856, -102.2839],
    ['Ciudad Lázaro Cárdenas', 'Lazaro Cardenas', 17.9583, -102.1931],
    ['Apatzingán', 'Apatzingan', 19.0886, -102.3508],
    ['Zitácuaro', 'Zitacuaro', 19.4361, -100.3572],
    ['Pátzcuaro', 'Patzcuaro', 19.5158, -101.6089],
    ['La Piedad', 'La Piedad', 20.3422, -102.0222],
  ],
  'MX-MOR': [
    ['Cuernavaca', 'Cuernavaca', 18.9242, -99.2216],
    ['Jiutepec', 'Jiutepec', 18.8814, -99.1778],
    ['Cuautla', 'Cuautla', 18.8122, -98.9556],
    ['Temixco', 'Temixco', 18.8447, -99.2239],
    ['Yautepec', 'Yautepec', 18.8833, -99.0667],
    ['Emiliano Zapata', 'Emiliano Zapata', 18.84, -99.1836],
    ['Jojutla', 'Jojutla', 18.615, -99.1803],
  ],
  'MX-NAY': [
    ['Tepic', 'Tepic', 21.5042, -104.8946],
    ['Bahía de Banderas (Nuevo Vallarta)', 'Nuevo Vallarta', 20.7019, -105.2947],
    ['Santiago Ixcuintla', 'Santiago Ixcuintla', 21.8125, -105.2083],
    ['Compostela', 'Compostela', 21.2378, -104.9006],
    ['Xalisco', 'Xalisco', 21.4442, -104.8997],
  ],
  'MX-NLE': [
    ['Monterrey', 'Monterrey', 25.6866, -100.3161],
    ['Guadalupe', 'Guadalupe', 25.6768, -100.2565],
    ['Apodaca', 'Apodaca', 25.7803, -100.1887],
    ['San Nicolás de los Garza', 'San Nicolas de los Garza', 25.7417, -100.3022],
    ['General Escobedo', 'General Escobedo', 25.7969, -100.3197],
    ['Santa Catarina', 'Santa Catarina', 25.6733, -100.4581],
    ['San Pedro Garza García', 'San Pedro Garza Garcia', 25.6572, -100.4028],
    ['Juárez', 'Juarez', 25.6472, -100.0958],
    ['García', 'Garcia', 25.8117, -100.5878],
    ['Cadereyta Jiménez', 'Cadereyta Jimenez', 25.5889, -99.9917],
    ['Linares', 'Linares', 24.8589, -99.5678],
  ],
  'MX-OAX': [
    ['Oaxaca de Juárez', 'Oaxaca', 17.0732, -96.7266],
    ['San Juan Bautista Tuxtepec', 'Tuxtepec', 18.0858, -96.1244],
    ['Salina Cruz', 'Salina Cruz', 16.1825, -95.1958],
    ['Juchitán de Zaragoza', 'Juchitan de Zaragoza', 16.4361, -95.0197],
    ['Huajuapan de León', 'Huajuapan de Leon', 17.8069, -97.7764],
    ['Puerto Escondido', 'Puerto Escondido', 15.8719, -97.0767],
    ['Santa María Huatulco', 'Huatulco', 15.7689, -96.1353],
  ],
  'MX-PUE': [
    ['Puebla de Zaragoza', 'Puebla', 19.0414, -98.2063],
    ['Tehuacán', 'Tehuacan', 18.4619, -97.3928],
    ['San Martín Texmelucan', 'San Martin Texmelucan', 19.2844, -98.4389],
    ['San Andrés Cholula', 'San Andres Cholula', 19.0511, -98.2975],
    ['San Pedro Cholula', 'Cholula', 19.0633, -98.3064],
    ['Atlixco', 'Atlixco', 18.9089, -98.4364],
    ['Cuautlancingo', 'Cuautlancingo', 19.0928, -98.2725],
    ['Teziutlán', 'Teziutlan', 19.8172, -97.3603],
    ['Huauchinango', 'Huauchinango', 20.1739, -98.055],
  ],
  'MX-QUE': [
    ['Santiago de Querétaro', 'Queretaro', 20.5888, -100.3899],
    ['San Juan del Río', 'San Juan del Rio', 20.3889, -99.9961],
    ['Corregidora (El Pueblito)', 'El Pueblito', 20.5419, -100.4408],
    ['El Marqués', 'El Marques', 20.6083, -100.2789],
    ['Tequisquiapan', 'Tequisquiapan', 20.5222, -99.8919],
    ['Cadereyta de Montes', 'Cadereyta de Montes', 20.6953, -99.815],
  ],
  'MX-ROO': [
    ['Cancún (Benito Juárez)', 'Cancun', 21.1619, -86.8515],
    ['Playa del Carmen (Solidaridad)', 'Playa del Carmen', 20.6296, -87.0739],
    ['Chetumal (Othón P. Blanco)', 'Chetumal', 18.5001, -88.2961],
    ['Cozumel', 'Cozumel', 20.5083, -86.9458],
    ['Tulum', 'Tulum', 20.2114, -87.4654],
    ['Isla Mujeres', 'Isla Mujeres', 21.2322, -86.7341],
    ['Bacalar', 'Bacalar', 18.6783, -88.3925],
  ],
  'MX-SLP': [
    ['San Luis Potosí', 'San Luis Potosi', 22.1565, -100.9855],
    ['Soledad de Graciano Sánchez', 'Soledad de Graciano Sanchez', 22.1858, -100.9358],
    ['Ciudad Valles', 'Ciudad Valles', 21.9869, -99.0156],
    ['Matehuala', 'Matehuala', 23.6528, -100.6444],
    ['Rioverde', 'Rioverde', 21.93, -99.9922],
    ['Tamazunchale', 'Tamazunchale', 21.26, -98.7889],
  ],
  'MX-SIN': [
    ['Culiacán', 'Culiacan', 24.8091, -107.394],
    ['Mazatlán', 'Mazatlan', 23.2494, -106.4111],
    ['Los Mochis (Ahome)', 'Los Mochis', 25.7905, -108.9937],
    ['Guasave', 'Guasave', 25.5675, -108.4675],
    ['Guamúchil', 'Guamuchil', 25.4608, -108.0789],
    ['Navolato', 'Navolato', 24.7658, -107.6947],
  ],
  'MX-SON': [
    ['Hermosillo', 'Hermosillo', 29.0729, -110.9559],
    ['Ciudad Obregón (Cajeme)', 'Ciudad Obregon', 27.4828, -109.9304],
    ['Heroica Nogales', 'Nogales', 31.3012, -110.9422],
    ['San Luis Río Colorado', 'San Luis Rio Colorado', 32.4561, -114.7719],
    ['Navojoa', 'Navojoa', 27.0703, -109.4439],
    ['Heroica Guaymas', 'Guaymas', 27.9192, -110.8975],
    ['Agua Prieta', 'Agua Prieta', 31.3278, -109.5489],
    ['Puerto Peñasco', 'Puerto Penasco', 31.3168, -113.5365],
  ],
  'MX-TAB': [
    ['Villahermosa (Centro)', 'Villahermosa', 17.9895, -92.9475],
    ['Heroica Cárdenas', 'Cardenas', 17.9917, -93.375],
    ['Comalcalco', 'Comalcalco', 18.2636, -93.2244],
    ['Huimanguillo', 'Huimanguillo', 17.8325, -93.3908],
    ['Macuspana', 'Macuspana', 17.7589, -92.5969],
    ['Paraíso', 'Paraiso', 18.3975, -93.2125],
  ],
  'MX-TAM': [
    ['Reynosa', 'Reynosa', 26.0508, -98.2979],
    ['Heroica Matamoros', 'Matamoros', 25.869, -97.5027],
    ['Nuevo Laredo', 'Nuevo Laredo', 27.4779, -99.5496],
    ['Tampico', 'Tampico', 22.2331, -97.8611],
    ['Ciudad Victoria', 'Ciudad Victoria', 23.7369, -99.1411],
    ['Ciudad Madero', 'Ciudad Madero', 22.2756, -97.8314],
    ['Altamira', 'Altamira', 22.3933, -97.9389],
    ['Río Bravo', 'Rio Bravo', 25.9869, -98.0942],
  ],
  'MX-TLA': [
    ['Tlaxcala de Xicohténcatl', 'Tlaxcala', 19.3182, -98.2375],
    ['Apizaco', 'Apizaco', 19.415, -98.1419],
    ['Huamantla', 'Huamantla', 19.3142, -97.9233],
    ['Chiautempan', 'Chiautempan', 19.3133, -98.1947],
    ['San Pablo del Monte', 'San Pablo del Monte', 19.1181, -98.1672],
    ['Calpulalpan', 'Calpulalpan', 19.5889, -98.5694],
  ],
  'MX-VER': [
    ['Veracruz', 'Veracruz', 19.1738, -96.1342],
    ['Xalapa-Enríquez', 'Xalapa', 19.5438, -96.9102],
    ['Coatzacoalcos', 'Coatzacoalcos', 18.1345, -94.4589],
    ['Córdoba', 'Cordoba', 18.8842, -96.9256],
    ['Poza Rica de Hidalgo', 'Poza Rica', 20.5332, -97.4595],
    ['Boca del Río', 'Boca del Rio', 19.1047, -96.1069],
    ['Orizaba', 'Orizaba', 18.8505, -97.1036],
    ['Minatitlán', 'Minatitlan', 17.9939, -94.5467],
    ['Tuxpan', 'Tuxpan', 20.9578, -97.4081],
    ['Papantla', 'Papantla', 20.4464, -97.3239],
    ['San Andrés Tuxtla', 'San Andres Tuxtla', 18.4486, -95.2131],
  ],
  'MX-YUC': [
    ['Mérida', 'Merida', 20.9674, -89.5926],
    ['Kanasín', 'Kanasin', 20.9353, -89.5558],
    ['Valladolid', 'Valladolid', 20.6896, -88.2022],
    ['Tizimín', 'Tizimin', 21.145, -88.1514],
    ['Progreso', 'Progreso', 21.2812, -89.6653],
    ['Umán', 'Uman', 20.8825, -89.7483],
  ],
  'MX-ZAC': [
    ['Zacatecas', 'Zacatecas', 22.7709, -102.5832],
    ['Guadalupe', 'Guadalupe', 22.7469, -102.5186],
    ['Fresnillo', 'Fresnillo', 23.1749, -102.8685],
    ['Jerez de García Salinas', 'Jerez', 22.6486, -102.9903],
    ['Río Grande', 'Rio Grande', 23.8269, -103.0303],
    ['Sombrerete', 'Sombrerete', 23.6336, -103.6392],
  ],
}

const aliasIndex = new Map()
for (const [code, aliases] of Object.entries(STATE_ALIASES)) {
  for (const a of aliases) aliasIndex.set(normLocKey(a), code)
}
for (const s of STATES) aliasIndex.set(normLocKey(s.name), s.code)

// Identifica el código ISO 3166-2 (MX-JAL, MX-DIF…) a partir de un nombre de estado en español o inglés.
export function matchStateCode(rawName) {
  const k = normLocKey(rawName)
  if (!k) return null
  if (aliasIndex.has(k)) return aliasIndex.get(k)
  // Caso especial: Google Ads a veces nombra al Estado de México simplemente "Mexico" cuando location_type = State.
  if (k === 'mexico') return 'MX-MEX'
  for (const [alias, code] of aliasIndex) {
    if (k === alias || (alias.length >= 5 && k.includes(alias))) return code
  }
  return null
}

// Catálogo base estructurado por estado: [{ id, name, queryName, locationName, stateCode, lat, lng }]
export const BUILTIN_MUNICIPALITIES = Object.fromEntries(
  Object.entries(RAW_MUNICIPALITIES).map(([stateCode, list]) => {
    const stateDfs = STATE_DFS_NAME[stateCode] ?? 'Mexico'
    return [
      stateCode,
      list.map(([name, queryName, lat, lng]) => ({
        id: `${stateCode}:${normLocKey(queryName)}`,
        name,
        queryName,
        locationName: queryName === 'Mexico City' ? stateDfs : `${queryName},${stateDfs}`,
        locationCode: null,
        stateCode,
        lat,
        lng,
      })),
    ]
  }),
)

// Busca coordenadas aproximadas (lat, lng) de una ciudad o municipio de México para graficarlo en el mapa SVG.
export function findCityCoords(cityName, stateCode = null) {
  const key = normLocKey(cityName)
  if (!key) return null
  const pools = stateCode && BUILTIN_MUNICIPALITIES[stateCode]
    ? [BUILTIN_MUNICIPALITIES[stateCode], ...Object.values(BUILTIN_MUNICIPALITIES)]
    : Object.values(BUILTIN_MUNICIPALITIES)

  for (const list of pools) {
    for (const m of list) {
      const k1 = normLocKey(m.name)
      const k2 = normLocKey(m.queryName)
      if (key === k1 || key === k2 || (key.length >= 4 && (k1.includes(key) || key.includes(k2)))) {
        return { lat: m.lat, lng: m.lng }
      }
    }
  }
  return null
}

// Centroide aproximado del estado como respaldo cuando una localidad menor no tiene coordenadas propias.
export function stateCentroid(stateCode) {
  const list = BUILTIN_MUNICIPALITIES[stateCode]
  if (!list?.length) return null
  const lat = list.reduce((s, m) => s + m.lat, 0) / list.length
  const lng = list.reduce((s, m) => s + m.lng, 0) / list.length
  return { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) }
}

// Une los municipios base del proyecto con el catálogo oficial vivo de DataForSEO sin duplicados.
export function mergeMunicipalities(stateCode, liveItems = []) {
  const base = BUILTIN_MUNICIPALITIES[stateCode] ?? []
  const byNorm = new Map()
  for (const b of base) {
    byNorm.set(normLocKey(b.queryName), { ...b })
    byNorm.set(normLocKey(b.name), { ...b })
  }
  const merged = base.map((b) => ({ ...b }))
  const usedNorms = new Set()
  for (const b of merged) {
    usedNorms.add(normLocKey(b.queryName))
    usedNorms.add(normLocKey(b.name))
  }

  for (const live of liveItems) {
    if (live.stateCode && live.stateCode !== stateCode) continue
    const shortName = String(live.name || '').split(',')[0].trim()
    const nk = normLocKey(shortName)
    if (!nk) continue
    const existing = merged.find((m) => normLocKey(m.queryName) === nk || normLocKey(m.name) === nk)
    if (existing) {
      if (live.locationCode) existing.locationCode = live.locationCode
      if (live.locationName) existing.locationName = live.locationName
    } else if (!usedNorms.has(nk)) {
      usedNorms.add(nk)
      const coords = findCityCoords(shortName, stateCode)
      merged.push({
        id: live.locationCode ? `dfs:${live.locationCode}` : `${stateCode}:${nk}`,
        name: shortName,
        queryName: shortName,
        locationName: live.locationName,
        locationCode: live.locationCode ?? null,
        stateCode,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
      })
    }
  }
  return merged
}
