(function () {
  const state = (window.TPI_STATE_DATA || []).find(item => item.slug === 'pennsylvania');
  if (!state) return;

  const additions = [
    [
      'Cambria County Old Stone Jail',
      'Ebensburg',
      'Historic Prison',
      'The Cambria County Old Stone Jail is a National Register-listed Gothic Revival jail whose cornerstone was laid in 1870 and whose original stone structure was completed in 1872. The building served as Cambria County’s jail from 1872 until 1997, added a four-story brick Annex in 1910, and was purchased by DSherwoodD Enterprises in 2022. Its history includes overcrowding, public hangings, and the reported 1884 disappearance of Michael “Mickey” Smith before his scheduled execution. The property is now undergoing repairs and hosts historical, prison, haunted tours, and booked paranormal investigations.',
      'The official site documents paranormal sightings and activity and describes investigation reports and visitor material involving footsteps, voices, shadows, apparitions, and other unexplained experiences. These are reported accounts for research and discussion, not proof of paranormal activity.',
      'Warden’s Area; original Stone Jail cell blocks; dungeon basement; 1910 Annex / four-tier Bullpen; former kitchen, laundry, showers, and recreation areas; front, northside, and southside courtyards; surrounding stone wall',
      '201 North Center St., Ebensburg, PA 15931',
      'Booked tours or scheduled public/private investigations only; active repairs and restricted hazard areas; waiver and property rules apply; this is not an abandoned property',
      'https://old-stone-jail.com/'
    ],
    [
      'Cresson Sanatorium & Prison',
      'Cresson',
      'Historic Sanatorium / Prison',
      'Cresson is a 32-acre Central Pennsylvania institutional complex whose history spans a tuberculosis sanatorium opened in January 1913, a state hospital, Cresson State School and Hospital/Cresson Center, and SCI Cresson, which operated from 1987 until its 2013 closure. The official history also records the 1932 Children’s House, 1914 Grace Chapel, a 1973 fire that killed three residents, the nearby Union Cemetery memorial history, and the later private preservation effort led by the Sierens family.',
      'The official site hosts private and public paranormal investigations and describes Cresson as a location for paranormal experiences and ghost-hunting events. Reported experiences remain testimony and folklore for visitors and investigators to examine; they are not presented as proven facts.',
      'Upper 34 acres; approximately 20 open structures; former sanatorium wards and cottages; Children’s House / Maple House; Grace Chapel; former prison buildings and cell blocks; treatment spaces; power plant; underground tunnels; visitor building; outdoor roads and grounds',
      '251 Correction Road, Cresson, PA 16630',
      'Advance booking and waiver required; scheduled self-guided tours, photography, or paranormal events only; open areas only; Buildings F, G, and H and the chapel stairs/balcony are restricted; closed-toe shoes and a flashlight are required/recommended; obey marked boundaries and site staff',
      'https://www.cressonsanatorium.com/'
    ]
  ];

  for (const entry of additions) {
    if (!state.entries.some(existing => existing[0] === entry[0])) state.entries.push(entry);
  }
}());
