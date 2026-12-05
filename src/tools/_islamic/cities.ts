// Offline city list for prayer times and qibla: name, ISO country, latitude, longitude, and the IANA
// time zone when the country has more than one (else ZONE[cc]). Coordinates are city centres to two
// decimals (about 1 km), well inside the accuracy of prayer timetables.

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
Jerusalem,PS,31.78,35.23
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
Paramaribo,SR,5.85,-55.20`;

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
