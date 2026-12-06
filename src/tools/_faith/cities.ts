// Offline city list shared by every time-of-day tool (prayer times, sunrise, moonrise, zmanim, panchang):
// name, ISO country, latitude, longitude, and the IANA time zone when the country has more than one
// (else ZONE[cc]). About 950 cities, ordered by importance within the original Islamic list first (the
// picker's "guess from the device zone" takes the first city in that zone). Coordinates are city centres
// to two decimals (about 1 km). Append new cities at the end; `cityId` (name|cc) is what devices remember,
// so if a name or country must change, add the old id to RENAMED below. Jerusalem has no country code
// (shown as just "Jerusalem") and uses Asia/Jerusalem.

export type City = { name: string; cc: string; lat: number; lng: number; tz: string };

const ZONE: Record<string, string> = {
  PK: "Asia/Karachi", IN: "Asia/Kolkata", BD: "Asia/Dhaka", MY: "Asia/Kuala_Lumpur", SG: "Asia/Singapore", BN: "Asia/Brunei",
  SA: "Asia/Riyadh", AE: "Asia/Dubai", QA: "Asia/Qatar", KW: "Asia/Kuwait", BH: "Asia/Bahrain", OM: "Asia/Muscat", YE: "Asia/Aden",
  JO: "Asia/Amman", PS: "Asia/Hebron", LB: "Asia/Beirut", SY: "Asia/Damascus", IQ: "Asia/Baghdad", IR: "Asia/Tehran", AF: "Asia/Kabul",
  TR: "Europe/Istanbul", AZ: "Asia/Baku", UZ: "Asia/Tashkent", KZ: "Asia/Almaty", TJ: "Asia/Dushanbe", KG: "Asia/Bishkek", TM: "Asia/Ashgabat",
  EG: "Africa/Cairo", LY: "Africa/Tripoli", TN: "Africa/Tunis", DZ: "Africa/Algiers", MA: "Africa/Casablanca", SD: "Africa/Khartoum",
  SO: "Africa/Mogadishu", DJ: "Africa/Djibouti", ET: "Africa/Addis_Ababa", KE: "Africa/Nairobi", TZ: "Africa/Dar_es_Salaam", UG: "Africa/Kampala",
  NG: "Africa/Lagos", NE: "Africa/Niamey", TD: "Africa/Ndjamena", ML: "Africa/Bamako", SN: "Africa/Dakar", GM: "Africa/Banjul", GN: "Africa/Conakry",
  MR: "Africa/Nouakchott", BF: "Africa/Ouagadougou", CI: "Africa/Abidjan", GH: "Africa/Accra", CM: "Africa/Douala", ZA: "Africa/Johannesburg",
  MU: "Indian/Mauritius", MV: "Indian/Maldives", KM: "Indian/Comoro", LK: "Asia/Colombo", NP: "Asia/Kathmandu", MM: "Asia/Yangon", TH: "Asia/Bangkok",
  PH: "Asia/Manila", CN: "Asia/Shanghai", HK: "Asia/Hong_Kong", JP: "Asia/Tokyo", KR: "Asia/Seoul", TW: "Asia/Taipei", NZ: "Pacific/Auckland",
  GB: "Europe/London", IE: "Europe/Dublin", FR: "Europe/Paris", BE: "Europe/Brussels", NL: "Europe/Amsterdam", DE: "Europe/Berlin", AT: "Europe/Vienna",
  CH: "Europe/Zurich", IT: "Europe/Rome", ES: "Europe/Madrid", PT: "Europe/Lisbon", SE: "Europe/Stockholm", NO: "Europe/Oslo", DK: "Europe/Copenhagen",
  FI: "Europe/Helsinki", PL: "Europe/Warsaw", GR: "Europe/Athens", BA: "Europe/Sarajevo", AL: "Europe/Tirane", XK: "Europe/Belgrade", MK: "Europe/Skopje",
  BG: "Europe/Sofia", UA: "Europe/Kiev", CY: "Asia/Nicosia", AR: "America/Argentina/Buenos_Aires", CL: "America/Santiago", CO: "America/Bogota",
  PE: "America/Lima", VE: "America/Caracas", TT: "America/Port_of_Spain", GY: "America/Guyana", SR: "America/Paramaribo",
  US: "America/New_York", CA: "America/Toronto", BR: "America/Sao_Paulo", MX: "America/Mexico_City", AU: "Australia/Sydney", ID: "Asia/Jakarta", RU: "Europe/Moscow",
  IL: "Asia/Jerusalem", VN: "Asia/Ho_Chi_Minh", KH: "Asia/Phnom_Penh", LA: "Asia/Vientiane", BT: "Asia/Thimphu", MN: "Asia/Ulaanbaatar",
  MO: "Asia/Macau", KP: "Asia/Pyongyang", CZ: "Europe/Prague", HU: "Europe/Budapest", SK: "Europe/Bratislava", RO: "Europe/Bucharest",
  RS: "Europe/Belgrade", HR: "Europe/Zagreb", SI: "Europe/Ljubljana", LT: "Europe/Vilnius", LV: "Europe/Riga", EE: "Europe/Tallinn",
  BY: "Europe/Minsk", MD: "Europe/Chisinau", GE: "Asia/Tbilisi", AM: "Asia/Yerevan", IS: "Atlantic/Reykjavik", LU: "Europe/Luxembourg",
  MT: "Europe/Malta", VA: "Europe/Vatican", SJ: "Arctic/Longyearbyen", ER: "Africa/Asmara", RW: "Africa/Kigali", ZW: "Africa/Harare",
  ZM: "Africa/Lusaka", AO: "Africa/Luanda", CD: "Africa/Kinshasa", MZ: "Africa/Maputo", MG: "Indian/Antananarivo", NA: "Africa/Windhoek",
  BW: "Africa/Gaborone", TG: "Africa/Lome", BJ: "Africa/Porto-Novo", SL: "Africa/Freetown", LR: "Africa/Monrovia", SS: "Africa/Juba",
  BI: "Africa/Bujumbura", MW: "Africa/Blantyre", UY: "America/Montevideo", PY: "America/Asuncion", BO: "America/La_Paz", EC: "America/Guayaquil",
  PA: "America/Panama", CR: "America/Costa_Rica", GT: "America/Guatemala", CU: "America/Havana", DO: "America/Santo_Domingo", JM: "America/Jamaica",
  PR: "America/Puerto_Rico", HN: "America/Tegucigalpa", SV: "America/El_Salvador", NI: "America/Managua", FJ: "Pacific/Fiji", PG: "Pacific/Port_Moresby",
};

// name,cc,lat,lng[,tz]   (tz only where it differs from ZONE[cc])
const RAW = `Makkah,SA,21.42,39.83
Madinah,SA,24.47,39.61
Riyadh,SA,24.71,46.68
Jeddah,SA,21.49,39.19
Dammam,SA,26.43,50.10
Khobar,SA,26.28,50.21
Taif,SA,21.27,40.42
Tabuk,SA,28.38,36.57
Buraidah,SA,26.33,43.97
Abha,SA,18.22,42.51
Khamis Mushait,SA,18.31,42.73
Hail,SA,27.52,41.69
Jazan,SA,16.89,42.55
Najran,SA,17.49,44.13
Al Ahsa,SA,25.38,49.59
Yanbu,SA,24.09,38.06
Jubail,SA,27.00,49.66
Al Kharj,SA,24.16,47.31
Karachi,PK,24.86,67.01
Lahore,PK,31.55,74.34
Faisalabad,PK,31.42,73.08
Rawalpindi,PK,33.60,73.04
Islamabad,PK,33.69,73.06
Multan,PK,30.20,71.47
Hyderabad,PK,25.40,68.37
Gujranwala,PK,32.16,74.19
Peshawar,PK,34.01,71.58
Quetta,PK,30.18,66.98
Sialkot,PK,32.49,74.53
Bahawalpur,PK,29.40,71.68
Sargodha,PK,32.08,72.67
Sukkur,PK,27.71,68.86
Larkana,PK,27.56,68.21
Mardan,PK,34.20,72.04
Abbottabad,PK,34.15,73.21
Gujrat,PK,32.57,74.08
Sahiwal,PK,30.66,73.11
Muzaffarabad,PK,34.37,73.47
Rahim Yar Khan,PK,28.42,70.30
Dera Ghazi Khan,PK,30.05,70.63
Mirpur,PK,33.15,73.75
Gwadar,PK,25.12,62.32
Gilgit,PK,35.92,74.31
Mingora,PK,34.78,72.36
Jhang,PK,31.27,72.32
Sheikhupura,PK,31.71,73.98
Kasur,PK,31.12,74.45
Okara,PK,30.81,73.45
Dera Ismail Khan,PK,31.83,70.90
Nawabshah,PK,26.24,68.41
Chiniot,PK,31.72,72.98
Kohat,PK,33.58,71.44
Jhelum,PK,32.93,73.73
Mansehra,PK,34.33,73.20
Mirpur Khas,PK,25.53,69.01
Bannu,PK,32.99,70.60
Delhi,IN,28.61,77.21
Mumbai,IN,19.08,72.88
Kolkata,IN,22.57,88.36
Chennai,IN,13.08,80.27
Bengaluru,IN,12.97,77.59
Hyderabad,IN,17.39,78.49
Ahmedabad,IN,23.02,72.57
Pune,IN,18.52,73.86
Surat,IN,21.17,72.83
Jaipur,IN,26.91,75.79
Lucknow,IN,26.85,80.95
Kanpur,IN,26.45,80.33
Nagpur,IN,21.15,79.09
Indore,IN,22.72,75.86
Bhopal,IN,23.26,77.41
Patna,IN,25.59,85.14
Srinagar,IN,34.08,74.80
Jammu,IN,32.73,74.86
Aligarh,IN,27.88,78.08
Malappuram,IN,11.07,76.07
Kozhikode,IN,11.26,75.78
Kochi,IN,9.93,76.27
Thiruvananthapuram,IN,8.52,76.94
Visakhapatnam,IN,17.69,83.22
Vadodara,IN,22.31,73.18
Ludhiana,IN,30.90,75.86
Amritsar,IN,31.63,74.87
Agra,IN,27.18,78.01
Varanasi,IN,25.32,82.97
Meerut,IN,28.98,77.71
Moradabad,IN,28.84,78.77
Bareilly,IN,28.37,79.43
Rampur,IN,28.81,79.03
Deoband,IN,29.69,77.68
Guwahati,IN,26.14,91.74
Ranchi,IN,23.34,85.31
Bhubaneswar,IN,20.30,85.82
Mangaluru,IN,12.91,74.86
Mysuru,IN,12.30,76.64
Coimbatore,IN,11.02,76.96
Madurai,IN,9.93,78.12
Chandigarh,IN,30.73,76.78
Aurangabad,IN,19.88,75.34
Nashik,IN,20.00,73.79
Malegaon,IN,20.55,74.53
Bhiwandi,IN,19.30,73.06
Raipur,IN,21.25,81.63
Dehradun,IN,30.32,78.03
Panaji,IN,15.49,73.83
Jodhpur,IN,26.24,73.02
Kota,IN,25.21,75.86
Gaya,IN,24.79,85.00
Dhaka,BD,23.81,90.41
Chattogram,BD,22.36,91.78
Khulna,BD,22.85,89.54
Rajshahi,BD,24.37,88.60
Sylhet,BD,24.89,91.87
Barishal,BD,22.70,90.37
Rangpur,BD,25.74,89.28
Mymensingh,BD,24.75,90.41
Cumilla,BD,23.46,91.18
Narayanganj,BD,23.62,90.50
Gazipur,BD,24.00,90.43
Cox's Bazar,BD,21.43,92.01
Bogura,BD,24.85,89.37
Jashore,BD,23.17,89.21
Jakarta,ID,-6.21,106.85
Surabaya,ID,-7.25,112.75
Bandung,ID,-6.92,107.61
Medan,ID,3.59,98.67
Semarang,ID,-6.97,110.42
Makassar,ID,-5.15,119.43,Asia/Makassar
Palembang,ID,-2.98,104.76
Tangerang,ID,-6.18,106.63
Depok,ID,-6.40,106.82
Bekasi,ID,-6.24,106.99
Bogor,ID,-6.60,106.80
Yogyakarta,ID,-7.80,110.36
Surakarta,ID,-7.57,110.82
Malang,ID,-7.98,112.63
Padang,ID,-0.95,100.35
Pekanbaru,ID,0.51,101.45
Banda Aceh,ID,5.55,95.32
Batam,ID,1.13,104.05
Bandar Lampung,ID,-5.43,105.26
Jambi,ID,-1.61,103.61
Serang,ID,-6.12,106.15
Cirebon,ID,-6.71,108.56
Tasikmalaya,ID,-7.33,108.22
Pontianak,ID,-0.03,109.33,Asia/Pontianak
Denpasar,ID,-8.65,115.22,Asia/Makassar
Mataram,ID,-8.58,116.12,Asia/Makassar
Balikpapan,ID,-1.27,116.83,Asia/Makassar
Samarinda,ID,-0.50,117.15,Asia/Makassar
Banjarmasin,ID,-3.32,114.59,Asia/Makassar
Manado,ID,1.47,124.84,Asia/Makassar
Palu,ID,-0.90,119.87,Asia/Makassar
Kendari,ID,-3.99,122.51,Asia/Makassar
Kupang,ID,-10.18,123.61,Asia/Makassar
Ambon,ID,-3.70,128.18,Asia/Jayapura
Jayapura,ID,-2.53,140.72,Asia/Jayapura
Kuala Lumpur,MY,3.14,101.69
Putrajaya,MY,2.93,101.69
Shah Alam,MY,3.07,101.52
George Town,MY,5.41,100.33
Johor Bahru,MY,1.49,103.74
Ipoh,MY,4.60,101.08
Kota Bharu,MY,6.13,102.24
Kuala Terengganu,MY,5.33,103.14
Alor Setar,MY,6.12,100.37
Malacca,MY,2.19,102.25
Seremban,MY,2.73,101.94
Kuantan,MY,3.81,103.33
Kota Kinabalu,MY,5.98,116.07,Asia/Kuching
Kuching,MY,1.55,110.34,Asia/Kuching
Singapore,SG,1.29,103.85
Bandar Seri Begawan,BN,4.90,114.94
Dubai,AE,25.20,55.27
Abu Dhabi,AE,24.45,54.38
Sharjah,AE,25.35,55.42
Ajman,AE,25.41,55.51
Al Ain,AE,24.21,55.75
Ras Al Khaimah,AE,25.79,55.94
Fujairah,AE,25.13,56.33
Umm Al Quwain,AE,25.56,55.55
Doha,QA,25.29,51.53
Kuwait City,KW,29.38,47.99
Manama,BH,26.23,50.59
Muscat,OM,23.59,58.41
Salalah,OM,17.02,54.09
Sohar,OM,24.35,56.71
Sanaa,YE,15.37,44.19
Aden,YE,12.79,45.02
Amman,JO,31.95,35.93
Irbid,JO,32.56,35.85
Zarqa,JO,32.07,36.09
Jerusalem,,31.78,35.23,Asia/Jerusalem
Gaza,PS,31.50,34.47,Asia/Gaza
Hebron,PS,31.53,35.10
Nablus,PS,32.22,35.25
Beirut,LB,33.89,35.50
Tripoli,LB,34.44,35.83
Damascus,SY,33.51,36.29
Aleppo,SY,36.20,37.13
Homs,SY,34.73,36.72
Baghdad,IQ,33.32,44.36
Basra,IQ,30.51,47.78
Mosul,IQ,36.34,43.13
Erbil,IQ,36.19,44.01
Najaf,IQ,32.03,44.35
Karbala,IQ,32.62,44.02
Sulaymaniyah,IQ,35.56,45.44
Tehran,IR,35.69,51.39
Mashhad,IR,36.30,59.61
Isfahan,IR,32.65,51.67
Shiraz,IR,29.59,52.58
Tabriz,IR,38.08,46.29
Qom,IR,34.64,50.88
Ahvaz,IR,31.32,48.67
Kabul,AF,34.56,69.21
Kandahar,AF,31.63,65.71
Herat,AF,34.35,62.20
Mazar-i-Sharif,AF,36.71,67.11
Jalalabad,AF,34.43,70.45
Istanbul,TR,41.01,28.98
Ankara,TR,39.93,32.86
Izmir,TR,38.42,27.14
Bursa,TR,40.19,29.06
Antalya,TR,36.90,30.71
Konya,TR,37.87,32.48
Adana,TR,37.00,35.32
Gaziantep,TR,37.07,37.38
Kayseri,TR,38.73,35.48
Diyarbakir,TR,37.91,40.24
Trabzon,TR,41.00,39.72
Sanliurfa,TR,37.16,38.80
Samsun,TR,41.29,36.33
Eskisehir,TR,39.78,30.52
Erzurum,TR,39.90,41.27
Mersin,TR,36.81,34.64
Baku,AZ,40.41,49.87
Tashkent,UZ,41.30,69.24
Samarkand,UZ,39.65,66.96
Bukhara,UZ,39.77,64.42
Almaty,KZ,43.24,76.89
Astana,KZ,51.17,71.45
Dushanbe,TJ,38.56,68.79
Bishkek,KG,42.87,74.59
Ashgabat,TM,37.96,58.33
Cairo,EG,30.04,31.24
Alexandria,EG,31.20,29.92
Giza,EG,30.01,31.21
Shubra El Kheima,EG,30.13,31.24
Port Said,EG,31.27,32.30
Suez,EG,29.97,32.53
Luxor,EG,25.69,32.64
Aswan,EG,24.09,32.90
Mansoura,EG,31.04,31.38
Tanta,EG,30.79,31.00
Asyut,EG,27.18,31.18
Ismailia,EG,30.60,32.27
Faiyum,EG,29.31,30.84
Zagazig,EG,30.59,31.50
Hurghada,EG,27.26,33.81
Sharm El Sheikh,EG,27.92,34.33
Minya,EG,28.11,30.75
Sohag,EG,26.56,31.69
Damanhur,EG,31.03,30.47
Tripoli,LY,32.89,13.19
Benghazi,LY,32.12,20.07
Misrata,LY,32.38,15.09
Tunis,TN,36.81,10.18
Sfax,TN,34.74,10.76
Sousse,TN,35.83,10.64
Algiers,DZ,36.75,3.06
Oran,DZ,35.70,-0.63
Constantine,DZ,36.37,6.61
Annaba,DZ,36.90,7.76
Blida,DZ,36.47,2.83
Setif,DZ,36.19,5.41
Casablanca,MA,33.57,-7.59
Rabat,MA,34.02,-6.83
Marrakesh,MA,31.63,-8.01
Fez,MA,34.03,-5.00
Tangier,MA,35.76,-5.83
Agadir,MA,30.43,-9.60
Meknes,MA,33.90,-5.55
Oujda,MA,34.68,-1.91
Khartoum,SD,15.50,32.56
Omdurman,SD,15.64,32.48
Port Sudan,SD,19.62,37.22
Mogadishu,SO,2.05,45.32
Hargeisa,SO,9.56,44.06
Djibouti,DJ,11.59,43.15
Addis Ababa,ET,9.03,38.74
Nairobi,KE,-1.29,36.82
Mombasa,KE,-4.04,39.67
Dar es Salaam,TZ,-6.79,39.21
Zanzibar,TZ,-6.17,39.20
Kampala,UG,0.35,32.58
Lagos,NG,6.52,3.38
Abuja,NG,9.08,7.40
Kano,NG,12.00,8.52
Ibadan,NG,7.38,3.95
Kaduna,NG,10.52,7.44
Maiduguri,NG,11.83,13.15
Sokoto,NG,13.06,5.24
Zaria,NG,11.09,7.71
Ilorin,NG,8.50,4.55
Port Harcourt,NG,4.82,7.03
Katsina,NG,12.99,7.60
Bauchi,NG,10.31,9.84
Benin City,NG,6.34,5.63
Jos,NG,9.90,8.86
Yola,NG,9.20,12.48
Gombe,NG,10.29,11.17
Abeokuta,NG,7.16,3.35
Enugu,NG,6.44,7.49
Minna,NG,9.61,6.55
Osogbo,NG,7.77,4.56
Niamey,NE,13.51,2.11
N'Djamena,TD,12.13,15.06
Bamako,ML,12.64,-8.00
Dakar,SN,14.72,-17.47
Touba,SN,14.85,-15.88
Banjul,GM,13.45,-16.58
Conakry,GN,9.64,-13.58
Nouakchott,MR,18.08,-15.98
Ouagadougou,BF,12.37,-1.52
Abidjan,CI,5.36,-4.01
Accra,GH,5.60,-0.19
Kumasi,GH,6.69,-1.62
Tamale,GH,9.40,-0.84
Yaounde,CM,3.85,11.50
Douala,CM,4.05,9.77
Johannesburg,ZA,-26.20,28.05
Pretoria,ZA,-25.75,28.19
Cape Town,ZA,-33.92,18.42
Durban,ZA,-29.86,31.03
Port Louis,MU,-20.16,57.50
Male,MV,4.18,73.51
Moroni,KM,-11.70,43.26
Colombo,LK,6.93,79.86
Kathmandu,NP,27.72,85.32
Yangon,MM,16.84,96.17
Bangkok,TH,13.76,100.50
Pattani,TH,6.87,101.25
Manila,PH,14.60,120.98
Cotabato City,PH,7.22,124.25
Marawi,PH,8.00,124.29
Zamboanga,PH,6.91,122.08
Davao,PH,7.19,125.46
Cebu,PH,10.32,123.89
Beijing,CN,39.90,116.41
Shanghai,CN,31.23,121.47
Guangzhou,CN,23.13,113.26
Xi'an,CN,34.34,108.94
Lanzhou,CN,36.06,103.83
Yinchuan,CN,38.49,106.23
Urumqi,CN,43.83,87.62
Kashgar,CN,39.47,75.99
Hong Kong,HK,22.32,114.17
Tokyo,JP,35.68,139.69
Osaka,JP,34.69,135.50
Seoul,KR,37.57,126.98
Taipei,TW,25.03,121.57
Sydney,AU,-33.87,151.21
Melbourne,AU,-37.81,144.96,Australia/Melbourne
Brisbane,AU,-27.47,153.03,Australia/Brisbane
Perth,AU,-31.95,115.86,Australia/Perth
Adelaide,AU,-34.93,138.60,Australia/Adelaide
Canberra,AU,-35.28,149.13
Auckland,NZ,-36.85,174.76
Wellington,NZ,-41.29,174.78
Christchurch,NZ,-43.53,172.64
London,GB,51.51,-0.13
Birmingham,GB,52.49,-1.89
Manchester,GB,53.48,-2.24
Bradford,GB,53.80,-1.76
Leeds,GB,53.80,-1.55
Leicester,GB,52.64,-1.13
Glasgow,GB,55.86,-4.25
Edinburgh,GB,55.95,-3.19
Liverpool,GB,53.41,-2.98
Sheffield,GB,53.38,-1.47
Luton,GB,51.88,-0.42
Blackburn,GB,53.75,-2.48
Cardiff,GB,51.48,-3.18
Bristol,GB,51.45,-2.59
Newcastle,GB,54.98,-1.62
Nottingham,GB,52.95,-1.15
Oldham,GB,53.54,-2.12
Dewsbury,GB,53.69,-1.63
Slough,GB,51.51,-0.59
Coventry,GB,52.41,-1.51
Preston,GB,53.76,-2.70
Belfast,GB,54.60,-5.93
Dublin,IE,53.35,-6.26
Paris,FR,48.86,2.35
Marseille,FR,43.30,5.37
Lyon,FR,45.76,4.84
Toulouse,FR,43.60,1.44
Lille,FR,50.63,3.06
Strasbourg,FR,48.57,7.75
Nice,FR,43.70,7.27
Bordeaux,FR,44.84,-0.58
Brussels,BE,50.85,4.35
Antwerp,BE,51.22,4.40
Amsterdam,NL,52.37,4.90
Rotterdam,NL,51.92,4.48
The Hague,NL,52.08,4.30
Berlin,DE,52.52,13.40
Hamburg,DE,53.55,9.99
Munich,DE,48.14,11.58
Cologne,DE,50.94,6.96
Frankfurt,DE,50.11,8.68
Stuttgart,DE,48.78,9.18
Dusseldorf,DE,51.23,6.77
Dortmund,DE,51.51,7.47
Duisburg,DE,51.43,6.76
Essen,DE,51.46,7.01
Vienna,AT,48.21,16.37
Zurich,CH,47.38,8.54
Geneva,CH,46.20,6.14
Rome,IT,41.90,12.50
Milan,IT,45.46,9.19
Madrid,ES,40.42,-3.70
Barcelona,ES,41.39,2.17
Ceuta,ES,35.89,-5.32
Melilla,ES,35.29,-2.94
Lisbon,PT,38.72,-9.14
Stockholm,SE,59.33,18.07
Gothenburg,SE,57.71,11.97
Malmo,SE,55.60,13.00
Oslo,NO,59.91,10.75
Copenhagen,DK,55.68,12.57
Helsinki,FI,60.17,24.94
Warsaw,PL,52.23,21.01
Athens,GR,37.98,23.73
Sarajevo,BA,43.86,18.41
Tirana,AL,41.33,19.82
Pristina,XK,42.66,21.17
Skopje,MK,42.00,21.43
Sofia,BG,42.70,23.32
Kyiv,UA,50.45,30.52
Nicosia,CY,35.19,33.38
Moscow,RU,55.76,37.62
Saint Petersburg,RU,59.93,30.34
Kazan,RU,55.80,49.11
Grozny,RU,43.32,45.69
Makhachkala,RU,42.98,47.50
Ufa,RU,54.74,55.97,Asia/Yekaterinburg
New York,US,40.71,-74.01
Jersey City,US,40.73,-74.08
Paterson,US,40.92,-74.17
Washington DC,US,38.91,-77.04
Philadelphia,US,39.95,-75.17
Baltimore,US,39.29,-76.61
Boston,US,42.36,-71.06
Atlanta,US,33.75,-84.39
Miami,US,25.76,-80.19
Orlando,US,28.54,-81.38
Tampa,US,27.95,-82.46
Charlotte,US,35.23,-80.84
Raleigh,US,35.78,-78.64
Columbus,US,39.96,-83.00
Cleveland,US,41.50,-81.69
Pittsburgh,US,40.44,-80.00
Detroit,US,42.33,-83.05,America/Detroit
Dearborn,US,42.32,-83.18,America/Detroit
Indianapolis,US,39.77,-86.16,America/Indiana/Indianapolis
Chicago,US,41.88,-87.63,America/Chicago
Milwaukee,US,43.04,-87.91,America/Chicago
Minneapolis,US,44.98,-93.27,America/Chicago
St. Louis,US,38.63,-90.20,America/Chicago
Kansas City,US,39.10,-94.58,America/Chicago
Nashville,US,36.16,-86.78,America/Chicago
Houston,US,29.76,-95.37,America/Chicago
Dallas,US,32.78,-96.80,America/Chicago
Austin,US,30.27,-97.74,America/Chicago
San Antonio,US,29.42,-98.49,America/Chicago
Denver,US,39.74,-104.99,America/Denver
Salt Lake City,US,40.76,-111.89,America/Denver
Phoenix,US,33.45,-112.07,America/Phoenix
Las Vegas,US,36.17,-115.14,America/Los_Angeles
Los Angeles,US,34.05,-118.24,America/Los_Angeles
Anaheim,US,33.84,-117.91,America/Los_Angeles
San Diego,US,32.72,-117.16,America/Los_Angeles
San Francisco,US,37.77,-122.42,America/Los_Angeles
San Jose,US,37.34,-121.89,America/Los_Angeles
Sacramento,US,38.58,-121.49,America/Los_Angeles
Portland,US,45.52,-122.68,America/Los_Angeles
Seattle,US,47.61,-122.33,America/Los_Angeles
Anchorage,US,61.22,-149.90,America/Anchorage
Honolulu,US,21.31,-157.86,Pacific/Honolulu
Toronto,CA,43.65,-79.38
Mississauga,CA,43.59,-79.64
Brampton,CA,43.73,-79.76
Hamilton,CA,43.26,-79.87
London,CA,42.98,-81.25
Windsor,CA,42.31,-83.04
Ottawa,CA,45.42,-75.70
Montreal,CA,45.50,-73.57
Quebec City,CA,46.81,-71.21
Halifax,CA,44.65,-63.58,America/Halifax
Winnipeg,CA,49.90,-97.14,America/Winnipeg
Regina,CA,50.45,-104.62,America/Regina
Saskatoon,CA,52.13,-106.67,America/Regina
Calgary,CA,51.05,-114.07,America/Edmonton
Edmonton,CA,53.55,-113.49,America/Edmonton
Vancouver,CA,49.28,-123.12,America/Vancouver
Surrey,CA,49.19,-122.85,America/Vancouver
Mexico City,MX,19.43,-99.13
Guadalajara,MX,20.66,-103.35
Monterrey,MX,25.69,-100.32,America/Monterrey
Tijuana,MX,32.51,-117.04,America/Tijuana
Cancun,MX,21.16,-86.85,America/Cancun
Sao Paulo,BR,-23.55,-46.63
Rio de Janeiro,BR,-22.91,-43.17
Brasilia,BR,-15.79,-47.88
Belo Horizonte,BR,-19.92,-43.94
Curitiba,BR,-25.43,-49.27
Foz do Iguacu,BR,-25.52,-54.59
Porto Alegre,BR,-30.03,-51.23
Salvador,BR,-12.97,-38.50,America/Bahia
Recife,BR,-8.05,-34.88,America/Recife
Fortaleza,BR,-3.73,-38.53,America/Fortaleza
Manaus,BR,-3.12,-60.02,America/Manaus
Buenos Aires,AR,-34.60,-58.38
Santiago,CL,-33.45,-70.67
Bogota,CO,4.71,-74.07
Lima,PE,-12.05,-77.04
Caracas,VE,10.48,-66.90
Port of Spain,TT,10.65,-61.52
Georgetown,GY,6.80,-58.16
Paramaribo,SR,5.85,-55.20
Ghaziabad,IN,28.67,77.45
Noida,IN,28.54,77.39
Gurugram,IN,28.46,77.03
Faridabad,IN,28.41,77.32
Thane,IN,19.22,72.98
Ujjain,IN,23.18,75.78
Gwalior,IN,26.22,78.18
Jabalpur,IN,23.18,79.99
Rajkot,IN,22.30,70.80
Bhavnagar,IN,21.76,72.15
Jamnagar,IN,22.47,70.06
Gandhinagar,IN,23.22,72.65
Navsari,IN,20.95,72.92
Udvada,IN,20.48,72.87
Sanjan,IN,20.20,72.80
Valsad,IN,20.61,72.93
Dwarka,IN,22.24,68.97
Somnath,IN,20.89,70.40
Palitana,IN,21.52,71.83
Udaipur,IN,24.59,73.71
Mount Abu,IN,24.59,72.71
Ajmer,IN,26.45,74.64
Pushkar,IN,26.49,74.55
Bikaner,IN,28.02,73.31
Jalandhar,IN,31.33,75.58
Patiala,IN,30.34,76.39
Bathinda,IN,30.21,74.95
Mohali,IN,30.70,76.72
Anandpur Sahib,IN,31.24,76.50
Talwandi Sabo,IN,29.98,75.08
Nanded,IN,19.15,77.32
Kurukshetra,IN,29.97,76.88
Haridwar,IN,29.95,78.16
Rishikesh,IN,30.09,78.27
Shimla,IN,31.10,77.17
Dharamshala,IN,32.22,76.32
Leh,IN,34.16,77.58
Prayagraj,IN,25.44,81.85
Ayodhya,IN,26.80,82.20
Mathura,IN,27.49,77.67
Vrindavan,IN,27.58,77.70
Gorakhpur,IN,26.76,83.37
Bodh Gaya,IN,24.70,84.99
Kushinagar,IN,26.74,83.89
Sarnath,IN,25.38,83.02
Siliguri,IN,26.73,88.40
Darjeeling,IN,27.04,88.26
Gangtok,IN,27.33,88.61
Shillong,IN,25.58,91.89
Imphal,IN,24.82,93.94
Agartala,IN,23.83,91.29
Cuttack,IN,20.46,85.88
Puri,IN,19.81,85.83
Vijayawada,IN,16.51,80.65
Guntur,IN,16.31,80.44
Tirupati,IN,13.63,79.42
Nellore,IN,14.44,79.99
Warangal,IN,17.97,79.59
Rajahmundry,IN,17.00,81.80
Kakinada,IN,16.99,82.25
Hubballi,IN,15.36,75.12
Belagavi,IN,15.85,74.50
Udupi,IN,13.34,74.75
Shravanabelagola,IN,12.86,76.49
Tiruchirappalli,IN,10.80,78.69
Salem,IN,11.66,78.15
Tirunelveli,IN,8.71,77.76
Thanjavur,IN,10.79,79.14
Kanchipuram,IN,12.83,79.70
Rameswaram,IN,9.29,79.31
Puducherry,IN,11.93,79.83
Thrissur,IN,10.53,76.21
Kollam,IN,8.89,76.61
Kannur,IN,11.87,75.37
Solapur,IN,17.66,75.91
Kolhapur,IN,16.70,74.24
Pandharpur,IN,17.68,75.33
Shirdi,IN,19.77,74.48
Jhansi,IN,25.45,78.57
Muzaffarpur,IN,26.12,85.39
Bhagalpur,IN,25.24,86.98
Jamshedpur,IN,22.80,86.20
Dhanbad,IN,23.80,86.43
Bilaspur,IN,22.08,82.15
Nankana Sahib,PK,31.45,73.71
Kartarpur,PK,32.08,75.02
Hasan Abdal,PK,33.82,72.69
Pokhara,NP,28.21,83.99
Lalitpur,NP,27.67,85.32
Bhaktapur,NP,27.67,85.43
Biratnagar,NP,26.45,87.27
Birgunj,NP,27.01,84.88
Janakpur,NP,26.73,85.93
Lumbini,NP,27.48,83.28
Nepalgunj,NP,28.05,81.62
Dharan,NP,26.81,87.28
Butwal,NP,27.70,83.45
Kandy,LK,7.29,80.63
Galle,LK,6.05,80.22
Jaffna,LK,9.66,80.02
Anuradhapura,LK,8.31,80.40
Negombo,LK,7.21,79.84
Trincomalee,LK,8.59,81.21
Batticaloa,LK,7.71,81.69
Kurunegala,LK,7.49,80.36
Chiang Mai,TH,18.79,98.98
Phuket,TH,7.88,98.39
Khon Kaen,TH,16.43,102.84
Nakhon Ratchasima,TH,14.97,102.10
Udon Thani,TH,17.41,102.79
Hat Yai,TH,7.01,100.47
Ayutthaya,TH,14.35,100.57
Chiang Rai,TH,19.91,99.83
Pattaya,TH,12.93,100.88
Ubon Ratchathani,TH,15.24,104.85
Nakhon Si Thammarat,TH,8.43,99.96
Mandalay,MM,21.96,96.09
Naypyidaw,MM,19.75,96.13
Bagan,MM,21.17,94.86
Mawlamyine,MM,16.49,97.63
Bago,MM,17.34,96.48
Sittwe,MM,20.15,92.90
Hanoi,VN,21.03,105.85
Ho Chi Minh City,VN,10.82,106.63
Da Nang,VN,16.05,108.20
Hai Phong,VN,20.86,106.68
Can Tho,VN,10.03,105.78
Hue,VN,16.46,107.59
Nha Trang,VN,12.24,109.19
Bien Hoa,VN,10.95,106.82
Vung Tau,VN,10.35,107.08
Da Lat,VN,11.94,108.44
Quy Nhon,VN,13.78,109.22
Buon Ma Thuot,VN,12.67,108.04
Nam Dinh,VN,20.43,106.18
Vinh,VN,18.67,105.69
Ha Long,VN,20.95,107.08
Thai Nguyen,VN,21.59,105.85
Phnom Penh,KH,11.56,104.92
Siem Reap,KH,13.36,103.86
Battambang,KH,13.10,103.20
Vientiane,LA,17.97,102.63
Luang Prabang,LA,19.89,102.13
Thimphu,BT,27.47,89.64
Paro,BT,27.43,89.41
Ulaanbaatar,MN,47.89,106.91
Shenzhen,CN,22.54,114.06
Chengdu,CN,30.57,104.07
Chongqing,CN,29.56,106.55
Wuhan,CN,30.59,114.31
Hangzhou,CN,30.27,120.16
Nanjing,CN,32.06,118.80
Tianjin,CN,39.13,117.20
Suzhou,CN,31.30,120.59
Xiamen,CN,24.48,118.09
Fuzhou,CN,26.07,119.30
Qingdao,CN,36.07,120.38
Shenyang,CN,41.81,123.43
Harbin,CN,45.80,126.53
Dalian,CN,38.91,121.60
Jinan,CN,36.65,117.12
Zhengzhou,CN,34.75,113.63
Changsha,CN,28.23,112.94
Kunming,CN,25.04,102.71
Nanning,CN,22.82,108.32
Lhasa,CN,29.65,91.17
Hefei,CN,31.82,117.23
Shantou,CN,23.35,116.68
Dongguan,CN,23.02,113.75
Foshan,CN,23.02,113.12
Macau,MO,22.20,113.55
Kaohsiung,TW,22.63,120.30
Taichung,TW,24.15,120.67
Tainan,TW,22.99,120.21
Busan,KR,35.18,129.08
Incheon,KR,37.46,126.71
Daegu,KR,35.87,128.60
Daejeon,KR,36.35,127.38
Gwangju,KR,35.16,126.85
Ulsan,KR,35.54,129.31
Suwon,KR,37.26,127.03
Jeju,KR,33.50,126.53
Pyongyang,KP,39.04,125.76
Yokohama,JP,35.44,139.64
Nagoya,JP,35.18,136.91
Sapporo,JP,43.06,141.35
Fukuoka,JP,33.59,130.40
Kobe,JP,34.69,135.20
Kyoto,JP,35.01,135.77
Kawasaki,JP,35.53,139.70
Saitama,JP,35.86,139.65
Hiroshima,JP,34.39,132.46
Sendai,JP,38.27,140.87
Nara,JP,34.69,135.80
Naha,JP,26.21,127.68
Kagoshima,JP,31.60,130.56
Niigata,JP,37.92,139.04
Kanazawa,JP,36.56,136.66
Ise,JP,34.49,136.71
Tel Aviv,IL,32.08,34.78
Haifa,IL,32.79,34.99
Bnei Brak,IL,32.08,34.83
Beersheba,IL,31.25,34.79
Netanya,IL,32.33,34.86
Ashdod,IL,31.80,34.65
Petah Tikva,IL,32.09,34.89
Rishon LeZion,IL,31.97,34.79
Safed,IL,32.96,35.50
Tiberias,IL,32.79,35.53
Eilat,IL,29.56,34.95
Beit Shemesh,IL,31.75,34.99
Modiin,IL,31.90,35.01
Raanana,IL,32.18,34.87
Acre,IL,32.93,35.08
Brooklyn,US,40.68,-73.94
Lakewood,US,40.10,-74.22
Monsey,US,41.11,-74.07
Teaneck,US,40.89,-74.01
Passaic,US,40.86,-74.13
Great Neck,US,40.80,-73.73
Edison,US,40.52,-74.41
Skokie,US,42.03,-87.73,America/Chicago
Silver Spring,US,38.99,-77.03
Boca Raton,US,26.37,-80.13
Fort Worth,US,32.76,-97.33,America/Chicago
Jacksonville,US,30.33,-81.66
Memphis,US,35.15,-90.05,America/Chicago
Louisville,US,38.25,-85.76,America/Kentucky/Louisville
Oklahoma City,US,35.47,-97.52,America/Chicago
Albuquerque,US,35.08,-106.65,America/Denver
Tucson,US,32.22,-110.97,America/Phoenix
El Paso,US,31.76,-106.49,America/Denver
New Orleans,US,29.95,-90.07,America/Chicago
Cincinnati,US,39.10,-84.51
Buffalo,US,42.89,-78.88
Richmond,US,37.54,-77.44
Omaha,US,41.26,-95.94,America/Chicago
Boise,US,43.62,-116.20,America/Boise
Fresno,US,36.74,-119.79,America/Los_Angeles
Yuba City,US,39.14,-121.62,America/Los_Angeles
Hartford,US,41.76,-72.68
Providence,US,41.82,-71.41
Savannah,US,32.08,-81.09
Charleston,US,32.78,-79.93
Birmingham,US,33.52,-86.80,America/Chicago
Des Moines,US,41.59,-93.62,America/Chicago
Madison,US,43.07,-89.40,America/Chicago
Spokane,US,47.66,-117.43,America/Los_Angeles
Fairbanks,US,64.84,-147.72,America/Anchorage
Utqiagvik,US,71.29,-156.79,America/Anchorage
Victoria,CA,48.43,-123.37,America/Vancouver
St. John's,CA,47.56,-52.71,America/St_Johns
Yellowknife,CA,62.45,-114.37,America/Edmonton
Whitehorse,CA,60.72,-135.06,America/Whitehorse
Iqaluit,CA,63.75,-68.52,America/Iqaluit
Kitchener,CA,43.45,-80.49
Oxford,GB,51.75,-1.26
Cambridge,GB,52.21,0.12
Aberdeen,GB,57.15,-2.09
Inverness,GB,57.48,-4.22
Wolverhampton,GB,52.59,-2.13
Gravesend,GB,51.44,0.37
Gateshead,GB,54.96,-1.60
Lerwick,GB,60.15,-1.15
Prague,CZ,50.08,14.44
Budapest,HU,47.50,19.04
Bratislava,SK,48.15,17.11
Bucharest,RO,44.43,26.10
Belgrade,RS,44.79,20.45
Zagreb,HR,45.81,15.98
Ljubljana,SI,46.06,14.51
Vilnius,LT,54.69,25.28
Riga,LV,56.95,24.11
Tallinn,EE,59.44,24.75
Minsk,BY,53.90,27.57
Chisinau,MD,47.01,28.86
Tbilisi,GE,41.72,44.79
Yerevan,AM,40.18,44.51
Reykjavik,IS,64.15,-21.94
Luxembourg,LU,49.61,6.13
Valletta,MT,35.90,14.51
Krakow,PL,50.06,19.94
Gdansk,PL,54.35,18.65
Wroclaw,PL,51.11,17.04
Poznan,PL,52.41,16.93
Lodz,PL,51.76,19.46
Czestochowa,PL,50.81,19.12
Lublin,PL,51.25,22.57
Odesa,UA,46.48,30.72
Lviv,UA,49.84,24.03
Kharkiv,UA,49.99,36.23
Thessaloniki,GR,40.64,22.94
Porto,PT,41.15,-8.61
Fatima,PT,39.62,-8.67
Seville,ES,37.39,-5.98
Valencia,ES,39.47,-0.38
Santiago de Compostela,ES,42.88,-8.54
Malaga,ES,36.72,-4.42
Bilbao,ES,43.26,-2.93
Naples,IT,40.85,14.27
Turin,IT,45.07,7.69
Florence,IT,43.77,11.26
Venice,IT,45.44,12.33
Palermo,IT,38.12,13.36
Bologna,IT,44.49,11.34
Vatican City,VA,41.90,12.45
Lourdes,FR,43.10,-0.05
Nantes,FR,47.22,-1.55
Montpellier,FR,43.61,3.88
Rennes,FR,48.11,-1.68
Sarcelles,FR,48.99,2.38
Leipzig,DE,51.34,12.37
Dresden,DE,51.05,13.74
Hanover,DE,52.38,9.73
Nuremberg,DE,49.45,11.08
Bremen,DE,53.08,8.80
Bergen,NO,60.39,5.32
Tromso,NO,69.65,18.96
Rovaniemi,FI,66.50,25.73
Longyearbyen,SJ,78.22,15.65
Murmansk,RU,68.97,33.08
Elista,RU,46.31,44.26
Novosibirsk,RU,55.01,82.93,Asia/Novosibirsk
Yekaterinburg,RU,56.84,60.61,Asia/Yekaterinburg
Krasnoyarsk,RU,56.01,92.89,Asia/Krasnoyarsk
Irkutsk,RU,52.29,104.30,Asia/Irkutsk
Ulan-Ude,RU,51.83,107.58,Asia/Irkutsk
Vladivostok,RU,43.12,131.89,Asia/Vladivostok
Yazd,IR,31.90,54.37
Kerman,IR,30.28,57.08
Karaj,IR,35.84,50.94
Rasht,IR,37.28,49.58
Hamadan,IR,34.80,48.51
Kermanshah,IR,34.31,47.07
Zahedan,IR,29.50,60.86
Bandar Abbas,IR,27.18,56.27
Urmia,IR,37.55,45.08
Ardabil,IR,38.25,48.29
Sari,IR,36.56,53.06
Lalibela,ET,12.03,39.04
Gondar,ET,12.60,37.47
Aksum,ET,14.12,38.72
Asmara,ER,15.32,38.93
Kigali,RW,-1.95,30.06
Harare,ZW,-17.83,31.05
Lusaka,ZM,-15.39,28.32
Luanda,AO,-8.84,13.23
Kinshasa,CD,-4.44,15.27
Lubumbashi,CD,-11.66,27.48,Africa/Lubumbashi
Maputo,MZ,-25.97,32.57
Antananarivo,MG,-18.88,47.51
Windhoek,NA,-22.56,17.08
Gaborone,BW,-24.63,25.92
Lome,TG,6.13,1.22
Cotonou,BJ,6.37,2.43
Freetown,SL,8.48,-13.23
Monrovia,LR,6.30,-10.80
Juba,SS,4.85,31.58
Ile-Ife,NG,7.47,4.56
Kisumu,KE,-0.09,34.77
Arusha,TZ,-3.39,36.68
Bujumbura,BI,-3.38,29.36
Lilongwe,MW,-13.96,33.79
Blantyre,MW,-15.79,35.01
Bloemfontein,ZA,-29.12,26.21
Gqeberha,ZA,-33.96,25.60
Montevideo,UY,-34.90,-56.16
Asuncion,PY,-25.26,-57.58
La Paz,BO,-16.50,-68.15
Santa Cruz,BO,-17.78,-63.18
Quito,EC,-0.18,-78.47
Guayaquil,EC,-2.19,-79.89
Panama City,PA,8.98,-79.52
San Jose,CR,9.93,-84.08
Guatemala City,GT,14.63,-90.51
Havana,CU,23.11,-82.37
Santo Domingo,DO,18.49,-69.93
Kingston,JM,17.97,-76.79
San Juan,PR,18.47,-66.11
Tegucigalpa,HN,14.07,-87.19
San Salvador,SV,13.69,-89.22
Managua,NI,12.11,-86.24
Merida,MX,20.97,-89.62,America/Merida
Puebla,MX,19.04,-98.21
Oaxaca,MX,17.07,-96.73
Leon,MX,21.12,-101.68
Queretaro,MX,20.59,-100.39
Chihuahua,MX,28.63,-106.09,America/Chihuahua
Hermosillo,MX,29.07,-110.96,America/Hermosillo
Palenque,MX,17.51,-91.98
Cordoba,AR,-31.42,-64.18,America/Argentina/Cordoba
Rosario,AR,-32.95,-60.65
Mendoza,AR,-32.89,-68.83,America/Argentina/Mendoza
Ushuaia,AR,-54.80,-68.30,America/Argentina/Ushuaia
Medellin,CO,6.24,-75.58
Cali,CO,3.45,-76.53
Cusco,PE,-13.53,-71.97
Arequipa,PE,-16.41,-71.54
Valparaiso,CL,-33.05,-71.62
Punta Arenas,CL,-53.16,-70.91,America/Punta_Arenas
Maracaibo,VE,10.65,-71.64
Belem,BR,-1.46,-48.50,America/Belem
Goiania,BR,-16.69,-49.26
Florianopolis,BR,-27.60,-48.55
Campinas,BR,-22.91,-47.06
Natal,BR,-5.79,-35.21,America/Fortaleza
Aparecida,BR,-22.85,-45.23
Gold Coast,AU,-28.02,153.40,Australia/Brisbane
Cairns,AU,-16.92,145.77,Australia/Brisbane
Hobart,AU,-42.88,147.33,Australia/Hobart
Darwin,AU,-12.46,130.84,Australia/Darwin
Newcastle,AU,-32.93,151.78
Dunedin,NZ,-45.88,170.50
Suva,FJ,-18.14,178.44
Port Moresby,PG,-9.44,147.18
Quezon City,PH,14.68,121.04
Iloilo,PH,10.72,122.56
Baguio,PH,16.40,120.60
Bacolod,PH,10.68,122.95`;

let cache: City[] | null = null;
export function cities(): City[] {
  if (cache) return cache;
  cache = RAW.split("\n").map((line) => {
    const [name, cc, lat, lng, tz] = line.split(",");
    return { name, cc, lat: +lat, lng: +lng, tz: tz || ZONE[cc] || "UTC" };
  });
  return cache;
}

export const cityId = (c: City) => `${c.name}|${c.cc}`;

/** Ids that changed after release, mapped to their current id so saved places still resolve. */
const RENAMED: Record<string, string> = { "Jerusalem|PS": "Jerusalem|" };
/** Find a city by id, following renamed ids. */
export const cityById = (id: string) => {
  const want = RENAMED[id] ?? id;
  return cities().find((c) => cityId(c) === want);
};
