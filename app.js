// Trivia Navicrack — lógica del juego

const CLAVE_GUARDADO = "rivalMasDebil";
const CLAVE_SONIDO = "rivalMasDebilSonido";

const NOMBRES_INICIALES = [
  "Vane", "Max", "Lalo Bo", "Lalo ort", "michelle", "michel",
  "mariel", "Mauro", "sofi", "yepez", "greta", "Emi",
  "Guille", "Vivi", "Yef", "Momi", "Baski", "Danga"
];

// ---------- Estado ----------

function estadoInicial(nombres) {
  return {
    pantalla: "config",          // "config" | "ronda" | "votacion" | "ganador"
    nombresConfig: nombres.slice(),
    activos: [],                 // [{ nombre, votos }]
    eliminados: [],              // [{ nombre, ronda, posicion, turnoAntes }]
    ronda: 1,
    turno: { actual: null, bolsa: [] } // bolsa = quién falta por tener turno en esta ronda
  };
}

function cargarEstado() {
  try {
    const texto = localStorage.getItem(CLAVE_GUARDADO);
    if (texto) {
      const datos = JSON.parse(texto);
      if (datos && Array.isArray(datos.nombresConfig) && Array.isArray(datos.activos)
          && Array.isArray(datos.eliminados) && typeof datos.ronda === "number") {
        if (!datos.turno) datos.turno = { actual: null, bolsa: [] };
        return datos;
      }
    }
  } catch (e) {
    // Si el guardado está dañado, empezamos de cero.
  }
  return estadoInicial(NOMBRES_INICIALES);
}

function guardarEstado() {
  try {
    localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(estado));
  } catch (e) {
    // Si el navegador no deja guardar, el juego sigue funcionando sin guardado.
  }
}

let estado = cargarEstado();

// ---------- Sonido (pitidos 8 bits generados en el navegador) ----------

let sonidoActivo = localStorage.getItem(CLAVE_SONIDO) !== "no";
let audio = null;

function obtenerAudio() {
  if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
  return audio;
}

function tono(frecuencia, inicio, duracion, tipo = "square", volumen = 0.12, frecuenciaFinal = null) {
  if (!sonidoActivo) return;
  try {
    obtenerAudio();
    const t0 = audio.currentTime + inicio;
    const osc = audio.createOscillator();
    const gan = audio.createGain();
    osc.type = tipo;
    osc.frequency.setValueAtTime(frecuencia, t0);
    if (frecuenciaFinal) osc.frequency.exponentialRampToValueAtTime(frecuenciaFinal, t0 + duracion);
    gan.gain.setValueAtTime(volumen, t0);
    gan.gain.exponentialRampToValueAtTime(0.001, t0 + duracion);
    osc.connect(gan).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + duracion + 0.02);
  } catch (e) {
    // Sin sonido si el navegador no lo permite.
  }
}

const sonidos = {
  voto()    { tono(1047, 0, 0.05); tono(1319, 0.04, 0.05); tono(1568, 0.08, 0.09); },
  menos()   { tono(440, 0, 0.07); tono(330, 0.06, 0.1); },
  turno()   { tono(392, 0, 0.06, "triangle", 0.2); tono(587, 0.07, 0.12, "triangle", 0.2); },
  empezar() { [262, 330, 392, 523, 659].forEach((f, i) => tono(f, i * 0.07, 0.09)); },
  empate()  { tono(140, 0, 0.18, "sawtooth", 0.1); tono(140, 0.24, 0.25, "sawtooth", 0.1); },
  fuera()   { tono(700, 0, 0.7, "square", 0.12, 80); },
  corto() {
    const notas = [[392, 0.1], [523, 0.1], [659, 0.1], [784, 0.1], [659, 0.1], [784, 0.1], [1047, 0.4]];
    let t = 0;
    notas.forEach(([f, d]) => { tono(f, t, d, "square", 0.09); t += d + 0.01; });
  },
  cortoJefe() {
    [[220, 0.18], [208, 0.18], [196, 0.18], [175, 0.5]].reduce((t, [f, d]) => {
      tono(f, t, d, "sawtooth", 0.1);
      tono(f / 2, t, d, "square", 0.08);
      return t + d + 0.02;
    }, 0);
    tono(900, 0.9, 0.5, "square", 0.06, 60);
  },
  fuego() { tono(500, 0, 0.35, "sawtooth", 0.06, 120); },
  golpe() { tono(160, 0, 0.12, "square", 0.14, 60); tono(1200, 0.02, 0.08, "square", 0.07, 400); },
  rugido() { tono(110, 0, 0.9, "sawtooth", 0.12, 55); tono(165, 0.05, 0.8, "square", 0.06, 70); },
  poder() { [392, 494, 587, 784, 988, 1175].forEach((f, i) => tono(f, i * 0.06, 0.1, "square", 0.07)); },
  explosion() { tono(300, 0, 1.2, "sawtooth", 0.16, 30); tono(80, 0, 1.2, "square", 0.12, 25); },
  regalo() { [784, 988, 1175, 1568].forEach((f, i) => tono(f, i * 0.09, 0.18, "triangle", 0.2)); },
  ganador() {
    const notas = [[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3], [784, 0.12], [1047, 0.6]];
    let t = 0;
    notas.forEach(([f, d]) => { tono(f, t, d, "square", 0.1); t += d + 0.02; });
  }
};

// ---------- Música de fondo (chiptune original, una melodía por pantalla) ----------

const CLAVE_MUSICA = "rivalMasDebilMusica";
let musicaActiva = localStorage.getItem(CLAVE_MUSICA) !== "no";
let hayInteraccion = false; // el navegador solo deja sonar tras el primer toque
let cortoVisible = false;   // durante el corto de transición la música calla
let batallaEnCurso = false; // durante la batalla final suena la épica 3

// Notas en número MIDI (60 = Do central); 0 = silencio. Cada paso es una corchea.
const PISTAS = {
  // Rondas normales: "Jingle Bells" (villancico tradicional, dominio público) en estilo plataformas 8 bits.
  ronda: {
    tempo: 150,
    staccato: 0.55,
    cascabel: true,
    melodia: [
      76, 0, 76, 0, 76, 0, 0, 0, 76, 0, 76, 0, 76, 0, 0, 0,
      76, 0, 79, 0, 72, 0, 0, 74, 76, 0, 0, 0, 0, 0, 0, 0,
      77, 0, 77, 0, 77, 0, 0, 77, 77, 0, 76, 0, 76, 0, 76, 76,
      76, 0, 74, 0, 74, 0, 76, 0, 74, 0, 0, 0, 79, 0, 0, 0,
      76, 0, 76, 0, 76, 0, 0, 0, 76, 0, 76, 0, 76, 0, 0, 0,
      76, 0, 79, 0, 72, 0, 0, 74, 76, 0, 0, 0, 0, 0, 0, 0,
      77, 0, 77, 0, 77, 0, 0, 77, 77, 0, 76, 0, 76, 0, 76, 76,
      79, 0, 79, 0, 77, 0, 74, 0, 72, 0, 0, 0, 84, 0, 0, 0
    ],
    armonia: [
      72, 0, 72, 0, 72, 0, 0, 0, 72, 0, 72, 0, 72, 0, 0, 0,
      72, 0, 75, 0, 68, 0, 0, 70, 72, 0, 0, 0, 0, 0, 0, 0,
      73, 0, 73, 0, 73, 0, 0, 73, 73, 0, 72, 0, 72, 0, 72, 72,
      72, 0, 70, 0, 70, 0, 72, 0, 70, 0, 0, 0, 75, 0, 0, 0,
      72, 0, 72, 0, 72, 0, 0, 0, 72, 0, 72, 0, 72, 0, 0, 0,
      72, 0, 75, 0, 68, 0, 0, 70, 72, 0, 0, 0, 0, 0, 0, 0,
      73, 0, 73, 0, 73, 0, 0, 73, 73, 0, 72, 0, 72, 0, 72, 72,
      75, 0, 75, 0, 73, 0, 70, 0, 68, 0, 0, 0, 80, 0, 0, 0
    ],
    bajo: [
      48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      41, 0, 48, 0, 41, 0, 48, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      50, 0, 57, 0, 50, 0, 57, 0, 43, 0, 50, 0, 43, 0, 50, 0,
      48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      41, 0, 48, 0, 41, 0, 48, 0, 48, 0, 55, 0, 48, 0, 55, 0,
      43, 0, 50, 0, 43, 0, 50, 0, 48, 0, 55, 0, 48, 0, 55, 0
    ]
  },
  // Votación normal: "God Rest Ye Merry Gentlemen" (tradicional), en menor para dar tensión.
  votacion: {
    tempo: 116,
    staccato: 0.8,
    cascabel: true,
    melodia: [
      64, 0, 64, 0, 71, 0, 71, 0, 69, 0, 67, 0, 66, 0, 64, 0,
      62, 0, 64, 0, 66, 0, 67, 0, 69, 0, 71, 0, 0, 0, 0, 0,
      64, 0, 64, 0, 71, 0, 71, 0, 69, 0, 67, 0, 66, 0, 64, 0,
      62, 0, 64, 0, 66, 0, 67, 0, 69, 0, 71, 0, 0, 0, 0, 0,
      71, 0, 72, 0, 69, 0, 71, 0, 72, 0, 74, 0, 76, 0, 71, 0,
      69, 0, 67, 0, 64, 0, 66, 0, 67, 0, 0, 0, 0, 0, 0, 0,
      66, 0, 64, 0, 67, 0, 0, 66, 67, 0, 69, 0, 71, 0, 72, 0,
      71, 0, 69, 0, 67, 0, 66, 0, 64, 0, 0, 0, 0, 0, 0, 0
    ],
    bajo: [
      40, 0, 47, 0, 40, 0, 47, 0, 38, 0, 45, 0, 35, 0, 47, 0
    ]
  },
  // Top 10 a top 6: épica (nivel 1).
  epica1: {
    tempo: 152,
    tambor: true,
    melodia: [
      69, 0, 69, 72, 0, 71, 69, 0, 68, 0, 68, 71, 0, 69, 68, 0,
      65, 0, 65, 69, 0, 67, 65, 0, 64, 0, 68, 71, 76, 0, 75, 0
    ],
    bajo: [
      45, 57, 45, 57, 45, 57, 45, 57, 44, 56, 44, 56, 44, 56, 44, 56,
      41, 53, 41, 53, 41, 53, 41, 53, 40, 52, 40, 52, 40, 52, 40, 52
    ]
  },
  // Top 5 a top 3: más épica (nivel 2), con arpegio y tambor en cada paso.
  epica2: {
    tempo: 168,
    tambor: "fuerte",
    melodia: [
      74, 0, 74, 77, 76, 74, 72, 74, 0, 70, 0, 72, 74, 0, 69, 0,
      74, 0, 74, 77, 79, 77, 76, 77, 81, 0, 79, 0, 77, 76, 74, 0
    ],
    bajo: [
      50, 62, 50, 62, 50, 62, 50, 62, 46, 58, 46, 58, 46, 58, 46, 58,
      48, 60, 48, 60, 48, 60, 48, 60, 45, 57, 45, 57, 45, 57, 45, 57
    ],
    arpegio: [
      62, 65, 69, 74, 62, 65, 69, 74, 58, 62, 65, 70, 58, 62, 65, 70,
      60, 64, 67, 72, 60, 64, 67, 72, 57, 61, 64, 69, 57, 61, 64, 69
    ]
  },
  // Gran final y batalla del ganador: la más épica (nivel 3).
  epica3: {
    tempo: 184,
    tambor: "fuerte",
    melodia: [
      76, 76, 79, 76, 83, 0, 81, 79, 78, 0, 79, 81, 83, 0, 0, 0,
      76, 76, 79, 76, 84, 0, 83, 81, 79, 78, 76, 78, 79, 81, 83, 86
    ],
    bajo: [
      40, 52, 40, 52, 40, 52, 40, 52, 47, 59, 47, 59, 47, 59, 47, 59,
      36, 48, 36, 48, 36, 48, 36, 48, 38, 50, 38, 50, 38, 50, 38, 50
    ],
    arpegio: [
      64, 67, 71, 76, 64, 67, 71, 76, 59, 63, 66, 71, 59, 63, 66, 71,
      60, 64, 67, 72, 60, 64, 67, 72, 62, 66, 69, 74, 62, 66, 69, 74
    ]
  },
  // Ganador: "We Wish You a Merry Christmas" (tradicional), en 3/4 y con cascabeles.
  // Batalla final: banda sonora propia de 16 s que acompaña cada fase (no se repite).
  batalla: {
    tempo: 180,
    tambor: "fuerte",
    unaVez: true,
    melodia: [
      64, 0, 0, 0, 64, 0, 0, 0, 67, 0, 71, 0,
      76, 0, 79, 76, 0, 74, 76, 0, 71, 0, 74, 0,
      76, 0, 79, 81, 0, 79, 76, 0, 74, 0, 71, 0,
      83, 0, 81, 79, 0, 76, 79, 0, 81, 0, 83, 0,
      77, 0, 77, 80, 0, 79, 77, 0, 75, 0, 79, 0,
      82, 0, 80, 79, 0, 77, 80, 0, 82, 0, 84, 0,
      64, 67, 71, 76, 79, 83, 88, 0, 0, 0, 0, 0,
      79, 79, 79, 84, 0, 0, 83, 84, 0, 0, 0, 0
    ],
    bajo: [
      40, 40, 40, 40, 40, 40, 40, 40, 43, 43, 47, 47,
      40, 52, 40, 52, 40, 52, 38, 50, 38, 50, 36, 48,
      40, 52, 40, 52, 40, 52, 38, 50, 38, 50, 36, 48,
      40, 52, 40, 52, 40, 52, 38, 50, 38, 50, 36, 48,
      41, 53, 41, 53, 41, 53, 39, 51, 39, 51, 37, 49,
      41, 53, 41, 53, 41, 53, 39, 51, 39, 51, 37, 49,
      40, 0, 0, 0, 0, 0, 28, 0, 0, 0, 0, 0,
      48, 0, 48, 0, 55, 0, 48, 0, 0, 0, 0, 0
    ],
    arpegio: [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      64, 67, 71, 76, 64, 67, 71, 76, 64, 67, 71, 76,
      64, 67, 71, 76, 64, 67, 71, 76, 64, 67, 71, 76,
      64, 67, 71, 76, 64, 67, 71, 76, 64, 67, 71, 76,
      65, 68, 72, 77, 65, 68, 72, 77, 65, 68, 72, 77,
      65, 68, 72, 77, 65, 68, 72, 77, 65, 68, 72, 77,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
    ]
  },
  ganador: {
    tempo: 172,
    staccato: 0.6,
    cascabel: true,
    melodia: [
      67, 0, 72, 0, 72, 74, 72, 71, 69, 0, 69, 0, 69, 0, 74, 0,
      74, 76, 74, 72, 71, 0, 67, 0, 67, 0, 76, 0, 76, 77, 76, 74,
      72, 0, 69, 0, 67, 67, 69, 0, 74, 0, 71, 0, 72, 0, 0, 0,
      0, 0
    ],
    armonia: [
      62, 0, 67, 0, 67, 69, 67, 66, 64, 0, 64, 0, 64, 0, 69, 0,
      69, 71, 69, 67, 66, 0, 62, 0, 62, 0, 71, 0, 71, 72, 71, 69,
      67, 0, 64, 0, 62, 62, 64, 0, 69, 0, 66, 0, 67, 0, 0, 0,
      0, 0
    ],
    bajo: [
      0, 0, 48, 0, 55, 0, 55, 0, 41, 0, 48, 0, 48, 0, 50, 0,
      57, 0, 57, 0, 43, 0, 50, 0, 50, 0, 40, 0, 47, 0, 47, 0,
      41, 0, 48, 0, 48, 0, 43, 0, 50, 0, 50, 0, 48, 0, 55, 0,
      55, 0
    ]
  }
};

const musica = { pista: null, paso: 0, siguiente: 0, temporizador: null, salida: null };

function frecuenciaMidi(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

function notaMusica(n, t, duracion, tipo, volumen) {
  const osc = audio.createOscillator();
  const gan = audio.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(frecuenciaMidi(n), t);
  gan.gain.setValueAtTime(volumen, t);
  gan.gain.exponentialRampToValueAtTime(0.0005, t + duracion);
  osc.connect(gan).connect(musica.salida);
  osc.start(t);
  osc.stop(t + duracion + 0.02);
}

let bufferRuido = null;

function cajaRuido(t, volumen = 0.06, agudo = false) {
  if (!bufferRuido) {
    bufferRuido = audio.createBuffer(1, audio.sampleRate * 0.1, audio.sampleRate);
    const datos = bufferRuido.getChannelData(0);
    for (let k = 0; k < datos.length; k++) datos[k] = Math.random() * 2 - 1;
  }
  const fuente = audio.createBufferSource();
  const gan = audio.createGain();
  fuente.buffer = bufferRuido;
  gan.gain.setValueAtTime(volumen, t);
  gan.gain.exponentialRampToValueAtTime(0.001, t + (agudo ? 0.05 : 0.08));
  if (agudo) {
    // Filtro agudo: suena a cascabel en vez de a tambor
    const filtro = audio.createBiquadFilter();
    filtro.type = "highpass";
    filtro.frequency.value = 7000;
    fuente.connect(filtro).connect(gan).connect(musica.salida);
  } else {
    fuente.connect(gan).connect(musica.salida);
  }
  fuente.start(t);
  fuente.stop(t + 0.1);
}


function cascabel(t, volumen) {
  cajaRuido(t, volumen, true);
}

// Programa las notas que tocan en los próximos 0,2 s.
function programarMusica() {
  const pista = PISTAS[musica.pista];
  if (!pista) return;
  const corchea = 60 / pista.tempo / 2;
  while (musica.siguiente < audio.currentTime + 0.2) {
    if (pista.unaVez && musica.paso >= pista.melodia.length) return;
    const i = musica.paso % pista.melodia.length;
    const largo = pista.staccato || 0.9;
    if (pista.melodia[i]) notaMusica(pista.melodia[i], musica.siguiente, corchea * largo, "square", 0.06);
    if (pista.armonia && pista.armonia[i]) notaMusica(pista.armonia[i], musica.siguiente, corchea * largo, "square", 0.025);
    // Cascabeles navideños en cada tiempo
    if (pista.cascabel && i % 2 === 0) cascabel(musica.siguiente, i % 4 === 0 ? 0.035 : 0.02);
    const b = pista.bajo[i % pista.bajo.length];
    if (b) notaMusica(b, musica.siguiente, corchea * 0.95, "triangle", 0.14);
    if (pista.arpegio && pista.arpegio[i % pista.arpegio.length]) notaMusica(pista.arpegio[i % pista.arpegio.length] + 12, musica.siguiente, corchea * 0.5, "square", 0.025);
    // Tambor: bombo grave en cada tiempo; en las pistas "fuerte", también caja (ruido) a contratiempo.
    if (pista.tambor && i % 2 === 0) notaMusica(i % 8 === 0 ? 36 : 31, musica.siguiente, 0.06, "square", 0.06);
    if (pista.tambor === "fuerte" && i % 4 === 2) cajaRuido(musica.siguiente);
    musica.siguiente += corchea;
    musica.paso++;
  }
}

function pararMusica() {
  clearInterval(musica.temporizador);
  musica.temporizador = null;
  if (musica.salida) {
    // Bajada rápida de volumen para que no corte en seco.
    const s = musica.salida;
    s.gain.setTargetAtTime(0, audio.currentTime, 0.05);
    setTimeout(() => s.disconnect(), 400);
    musica.salida = null;
  }
  musica.pista = null;
}

// Del top 10 al top 6: épica 1; del 5 al 3: épica 2; final y batalla: épica 3.
function pistaDeseada() {
  if (estado.pantalla === "ganador") return batallaEnCurso ? "batalla" : "ganador";
  const n = vistaPreviaJefe || (temaActual() ? jugadoresEnPantalla() : 0);
  if (n === 2) return "epica3";
  if (n >= 3 && n <= 5) return "epica2";
  if (n >= 6 && n <= 10) return "epica1";
  return estado.pantalla === "votacion" ? "votacion" : "ronda";
}

function actualizarMusica(forzar = false) {
  const deseada = !musicaActiva || !hayInteraccion || cortoVisible ? null : pistaDeseada();
  if (deseada === musica.pista) {
    // Si el audio estaba bloqueado, volver a encajar el ritmo con el reloj actual.
    if (forzar && musica.pista && audio) {
      musica.siguiente = Math.max(musica.siguiente, audio.currentTime + 0.05);
    }
    return;
  }
  if (musica.pista) pararMusica();
  if (!deseada) return;
  try {
    obtenerAudio();
    musica.salida = audio.createGain();
    musica.salida.gain.value = 1;
    musica.salida.connect(audio.destination);
    musica.pista = deseada;
    musica.paso = 0;
    musica.siguiente = audio.currentTime + 0.1;
    programarMusica();
    musica.temporizador = setInterval(programarMusica, 50);
  } catch (e) {
    musica.pista = null; // Sin música si el navegador no lo permite.
  }
}

// Desbloquear el audio con un toque. En iPhone hace falta en un "touchend" o "click",
// y además se pide que suene aunque el móvil esté en modo silencio.
function desbloquearAudio() {
  if (hayInteraccion && audio && audio.state === "running") return;
  hayInteraccion = true;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    obtenerAudio();
    const vacio = audio.createBuffer(1, 1, 22050);
    const fuente = audio.createBufferSource();
    fuente.buffer = vacio;
    fuente.connect(audio.destination);
    fuente.start(0);
  } catch (e) {
    // Sin audio si el navegador no lo permite.
  }
  if (audio && audio.state !== "running") {
    audio.resume().then(() => actualizarMusica(true)).catch(() => {});
  }
  actualizarMusica(true);
}

["pointerdown", "touchend", "click", "keydown"].forEach((evento) => {
  document.addEventListener(evento, desbloquearAudio, { capture: true });
});

// ---------- Elementos de la página ----------

const $ = (id) => document.getElementById(id);

const pantallas = {
  config: $("pantalla-config"),
  ronda: $("pantalla-ronda"),
  votacion: $("pantalla-votacion"),
  ganador: $("pantalla-ganador")
};
const zonaPartida = $("zona-partida");

const listaNombres = $("lista-nombres");
const avisoConfig = $("aviso-config");
const rejillaRonda = $("rejilla-ronda");
const rejillaVotos = $("rejilla-votos");
const avisoVotacion = $("aviso-votacion");
const listaEliminados = $("lista-eliminados");
const mensajeFuera = $("mensaje-fuera");

// ---------- Utilidades ----------

function mostrarAviso(elemento, texto) {
  elemento.textContent = texto;
  elemento.hidden = false;
}

function ocultarAviso(elemento) {
  elemento.textContent = "";
  elemento.hidden = true;
}

function crearBoton(texto, clase, alPulsar) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.textContent = texto;
  if (clase) boton.className = clase;
  boton.addEventListener("click", alPulsar);
  return boton;
}

function barajar(lista) {
  const copia = lista.slice();
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

// ---------- Turnos (aleatorios: cada jugador 1 vez por ronda) ----------

// Al empezar cada ronda: nuevo orden aleatorio con todos los activos.
function empezarTurnosDeRonda() {
  estado.turno = { actual: null, bolsa: barajar(estado.activos.map((j) => j.nombre)) };
  elegirSiguienteTurno();
}

// Pasa al siguiente de la ronda. Si ya pasaron todos, no hay más turnos (actual = null).
function elegirSiguienteTurno() {
  const nombresActivos = estado.activos.map((j) => j.nombre);
  estado.turno.bolsa = estado.turno.bolsa.filter((n) => nombresActivos.includes(n));
  estado.turno.actual = estado.turno.bolsa.length ? estado.turno.bolsa.shift() : null;
  estado.turno.frase = estado.turno.actual ? fraseParaTurno(estado.turno.actual) : "";
}

// ---------- Burlas del presentador (y piropos para Greta) ----------

const BURLAS = [
  "{n}, tranquilo: nadie espera nada de ti.",
  "Turno de {n}. Que alguien llame a un adulto.",
  "{n}, tu única neurona pide vacaciones.",
  "Atención: {n} va a intentar pensar. Abróchense los cinturones.",
  "{n}, si la ignorancia diera puntos, ya habrías ganado.",
  "Le toca a {n}. Bajen las expectativas, por favor.",
  "{n}, piensa rápido... bueno, piensa.",
  "{n}, eres la razón por la que el champú trae instrucciones.",
  "Con ustedes, {n}: el rival más débil desde que nació.",
  "{n}, hoy es un buen día para sorprendernos. Aunque lo dudo.",
  "{n}, tu cerebro está en modo avión.",
  "Turno de {n}. Aquí Google no te puede ayudar.",
  "{n}, ¿estudiaste o nada más vienes a decorar?",
  "{n}, eres como un error 404: respuesta no encontrada.",
  "Ánimo, {n}. Hasta un reloj descompuesto atina dos veces al día.",
  "{n}, contesta lo que sea, total, ya nos acostumbramos.",
  "{n}, tu wifi mental tiene una rayita.",
  "Le toca a {n}. Que sea rápido, para sufrir menos.",
  "{n}, eres el motivo por el que este juego tiene botón de deshacer.",
  "{n}, si fallas, nadie se va a sorprender.",
  "{n}, tienes cara de que vas a decir \"paso\".",
  "Aplausos para {n}... por llegar hasta aquí sin ayuda.",
  "{n}, cargando respuesta... 1%... 2%... error.",
  "{n}, hoy vienes con todo: con todo el desconocimiento.",
  "{n}, tu potencial es enorme. Lástima que no lo uses.",
  "{n}, la última vez que acertaste fue por accidente.",
  "Silencio todos: {n} está procesando. Esto va para largo.",
  "{n}, haz como que sabes. Te sale muy bien.",
  "{n}, eres el eslabón suelto de esta cadena.",
  "Turno de {n}. Que Dios nos agarre confesados."
];

// Frases para Greta aprobadas por el presentador. Solo estas; no añadir otras sin su permiso.
const PIROPOS = [
  "Mega crack",
  "Greta, que pro eres",
  "Grecrack",
  "Grepoxy",
  "Gretastica",
  "Greta, que crack",
  "Greta modo leyenda"
];

// Burla de despedida para el eliminado, en el corto de transición.
const DESPEDIDAS = [
  "Adiós, {n}. Nadie te va a extrañar... bueno, quizá tu silla.",
  "{n} se va. El promedio de inteligencia acaba de subir.",
  "Hasta nunca, {n}. Fuiste el eslabón más débil, y por mucho.",
  "{n} eliminado. Por fin un poco de paz.",
  "Chao, {n}. Te esperamos en la próxima... o mejor no.",
  "{n}, tu participación fue como el wifi del vecino: débil.",
  "Se fue {n}. Que alguien le explique qué pasó.",
  "{n} sale del juego. Ni la Calavera te quería aquí.",
  "Adiós, {n}. Tu cerebro ya puede volver a descansar.",
  "{n}, gracias por participar. Literalmente solo eso.",
  "Fuera {n}. Ahora sí se puede jugar en serio.",
  "{n}, te vas como llegaste: sin respuestas.",
  "Despidan a {n}. Lo intentó... creo.",
  "{n} eliminado. Ni Google te habría salvado.",
  "Bye, {n}. Te vamos a recordar... unos cinco minutos."
];

// Si eliminan a Greta, se usan las mismas frases aprobadas.
const DESPEDIDAS_GRETA = PIROPOS;

function despedidaPara(nombre) {
  if (esGreta(nombre)) {
    return DESPEDIDAS_GRETA[Math.floor(Math.random() * DESPEDIDAS_GRETA.length)];
  }
  if (!Array.isArray(estado.bolsaDespedidas) || estado.bolsaDespedidas.length === 0) {
    estado.bolsaDespedidas = barajar(DESPEDIDAS.map((_, i) => i));
  }
  const frase = DESPEDIDAS[estado.bolsaDespedidas.shift()].replaceAll("{n}", nombre);
  guardarEstado();
  return capitalizar(frase);
}

function esGreta(nombre) {
  return nombre.trim().toLowerCase() === "greta";
}

// Elige una frase al azar sin repetir hasta agotar la lista.
function fraseParaTurno(nombre) {
  const lista = esGreta(nombre) ? PIROPOS : BURLAS;
  const clave = esGreta(nombre) ? "bolsaPiropos" : "bolsaBurlas";
  // Quitar índices de listas antiguas (por si la lista cambió desde la última partida guardada).
  if (Array.isArray(estado[clave])) estado[clave] = estado[clave].filter((i) => i < lista.length);
  if (!Array.isArray(estado[clave]) || estado[clave].length === 0) {
    estado[clave] = barajar(lista.map((_, i) => i));
  }
  const indice = estado[clave].shift();
  const frase = lista[indice].replaceAll("{n}", nombre);
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

function turnosTerminados() {
  return estado.turno.actual === null && estado.turno.bolsa.length === 0;
}

function yaJugo(nombre) {
  return nombre !== estado.turno.actual && !estado.turno.bolsa.includes(nombre);
}

// ---------- Dibujar ----------

function dibujar() {
  Object.entries(pantallas).forEach(([nombre, el]) => {
    el.hidden = estado.pantalla !== nombre;
  });
  zonaPartida.hidden = estado.pantalla === "config";
  $("panel-efectos").hidden = estado.pantalla !== "config";
  const iconoSonido = sonidoActivo ? "iconoSonido" : "iconoSilencio";
  if ($("btn-sonido").dataset.icono !== iconoSonido) {
    $("btn-sonido").innerHTML = pixelSVG(SPRITES[iconoSonido], "icono");
    $("btn-sonido").dataset.icono = iconoSonido;
  }
  $("btn-musica").classList.toggle("apagado", !musicaActiva);
  dibujarTema();
  actualizarMusica();

  if (estado.pantalla === "config") dibujarConfig();
  if (estado.pantalla === "ronda") dibujarRonda();
  if (estado.pantalla === "votacion") dibujarVotacion();
  if (estado.pantalla === "ganador") dibujarGanador();
  if (estado.pantalla !== "config") dibujarEliminados();
}

function dibujarConfig() {
  listaNombres.innerHTML = "";
  estado.nombresConfig.forEach((nombre, i) => {
    const li = document.createElement("li");
    const fila = document.createElement("div");
    fila.className = "fila-nombre";

    const input = document.createElement("input");
    input.type = "text";
    input.value = nombre;
    input.placeholder = "Nombre";
    input.setAttribute("aria-label", "Jugador " + (i + 1));
    input.addEventListener("input", () => {
      estado.nombresConfig[i] = input.value;
      guardarEstado();
    });

    const quitar = crearBoton("X", "", () => {
      estado.nombresConfig.splice(i, 1);
      guardarEstado();
      dibujar();
    });
    quitar.setAttribute("aria-label", "Quitar jugador " + (i + 1));

    fila.append(input, quitar);
    li.append(fila);
    listaNombres.append(li);
  });
}

function columnasPara(n) {
  return n <= 2 ? 2 : Math.ceil(Math.sqrt(n * 1.8));
}

function dibujarRonda() {
  rejillaRonda.style.setProperty("--cols", columnasPara(estado.activos.length));
  $("ronda-numero").textContent = "RONDA " + estado.ronda;
  $("ronda-jugadores").textContent = "JUGADORES: " + estado.activos.length;
  const terminados = turnosTerminados();
  $("turno-nombre").textContent = terminados ? "¡YA JUGARON TODOS!" : (estado.turno.actual || "—");
  $("turno-quedan").textContent = terminados ? "" : "QUEDAN: " + estado.turno.bolsa.length;
  $("turno-frase").textContent = terminados ? "" : (estado.turno.frase || "");
  $("turno-frase").hidden = terminados || !estado.turno.frase;
  $("btn-siguiente").disabled = terminados;
  $("btn-siguiente").textContent = estado.turno.bolsa.length === 0 && !terminados
    ? "FIN DE TURNOS" : "SIGUIENTE TURNO";

  rejillaRonda.innerHTML = "";
  estado.activos.forEach((jugador) => {
    const li = document.createElement("li");
    li.className = "caja";
    if (jugador.nombre === estado.turno.actual) li.classList.add("caja-turno");
    else if (yaJugo(jugador.nombre)) li.classList.add("caja-jugado");
    const nombre = document.createElement("span");
    nombre.className = "caja-nombre";
    nombre.textContent = jugador.nombre;
    li.append(nombre);
    rejillaRonda.append(li);
  });
}

function dibujarVotacion(golpeado) {
  const total = estado.activos.reduce((suma, j) => suma + j.votos, 0);
  const maximo = Math.max(...estado.activos.map((j) => j.votos));
  $("votacion-numero").textContent = "VOTACION · RONDA " + estado.ronda;
  $("votacion-total").textContent = "VOTOS: " + total;

  rejillaVotos.style.setProperty("--cols", columnasPara(estado.activos.length));
  rejillaVotos.innerHTML = "";
  estado.activos.forEach((jugador) => {
    const li = document.createElement("li");
    li.className = "caja caja-voto";
    if (maximo > 0 && jugador.votos === maximo) li.classList.add("caja-lider");
    if (jugador === golpeado) li.classList.add("caja-golpe");

    const sumar = document.createElement("button");
    sumar.type = "button";
    sumar.className = "caja-boton";
    sumar.setAttribute("aria-label", "Sumar voto a " + jugador.nombre + ", tiene " + jugador.votos);
    sumar.addEventListener("click", () => cambiarVotos(jugador, +1));

    const nombre = document.createElement("span");
    nombre.className = "caja-nombre";
    nombre.textContent = jugador.nombre;

    const votos = document.createElement("span");
    votos.className = "caja-votos";
    const moneda = document.createElement("span");
    moneda.className = "moneda";
    votos.append(moneda, document.createTextNode(" " + jugador.votos));

    sumar.append(nombre, votos);

    const restar = crearBoton("−1", "btn-menos", () => cambiarVotos(jugador, -1));
    restar.setAttribute("aria-label", "Quitar voto a " + jugador.nombre);
    restar.disabled = jugador.votos === 0;

    li.append(sumar, restar);
    rejillaVotos.append(li);
  });
}

function dibujarGanador() {
  if (!batallaMostrada && mensajeFuera.hidden) iniciarBatalla();
  const ganador = estado.activos[0];
  $("nombre-ganador").textContent = ganador ? ganador.nombre : "";

  const estrellas = $("estrellas");
  estrellas.innerHTML = "";
  for (let i = 0; i < 18; i++) {
    const s = document.createElement("span");
    s.className = "estrella";
    s.textContent = "";
    s.style.left = Math.random() * 95 + "%";
    s.style.animationDuration = 2 + Math.random() * 3 + "s";
    s.style.animationDelay = -Math.random() * 5 + "s";
    estrellas.append(s);
  }
}

function dibujarEliminados() {
  listaEliminados.innerHTML = "";
  estado.eliminados.forEach((e) => {
    const li = document.createElement("li");
    li.textContent = "R" + e.ronda + " · " + e.nombre;
    listaEliminados.append(li);
  });
  $("sin-eliminados").hidden = estado.eliminados.length > 0;
  $("btn-deshacer").disabled = estado.eliminados.length === 0;
}

// ---------- Acciones ----------

// Portada: recuperar la lista original de 18 jugadores
async function restaurarJugadores() {
  const ok = await preguntar("¿Volver a poner los 18 jugadores originales?", "SÍ, RESTAURAR");
  if (!ok) return;
  estado.nombresConfig = NOMBRES_INICIALES.slice();
  ocultarAviso(avisoConfig);
  guardarEstado();
  dibujar();
}

function anadirJugador() {
  estado.nombresConfig.push("");
  guardarEstado();
  dibujar();
  const campos = listaNombres.querySelectorAll("input");
  if (campos.length) campos[campos.length - 1].focus();
}

// ---------- Vista previa de efectos (portada) ----------

function verCorto() {
  mostrarCorto({ tema: null, ronda: 1, quedan: estado.nombresConfig.length });
}

function verCortoJefe() {
  const n = vistaPreviaJefe || 10;
  mostrarCorto({ tema: TEMAS_TOP[n], ronda: 19 - n, quedan: n, finalistas: estado.nombresConfig.slice(0, 2) });
}

// Cada pulsación pasa al siguiente top: 10 → 9 → 8 → ... → final.
function verRondaJefe() {
  const orden = [10, 9, 8, 7, 6, 5, 4, 3, 2];
  const i = orden.indexOf(vistaPreviaJefe);
  vistaPreviaJefe = orden[(i + 1) % orden.length];
  const t = TEMAS_TOP[vistaPreviaJefe];
  $("btn-ver-ronda-jefe").textContent = "VER TOPS: " + t.top + " " + t.titulo;
  dibujar();
  window.scrollTo(0, 0);
}

function salirVistaPrevia() {
  vistaPreviaJefe = null;
  $("btn-ver-ronda-jefe").textContent = "VER TOPS (10 AL FINAL)";
  dibujar();
}

function empezarJuego() {
  vistaPreviaJefe = null;
  const nombres = estado.nombresConfig.map((n) => n.trim()).filter((n) => n !== "");

  if (nombres.length < 2) {
    mostrarAviso(avisoConfig, "Hacen falta al menos 2 jugadores con nombre.");
    return;
  }

  const vistos = new Set();
  const repetidos = new Set();
  nombres.forEach((n) => {
    const clave = n.toLowerCase();
    if (vistos.has(clave)) repetidos.add(n);
    vistos.add(clave);
  });
  if (repetidos.size > 0) {
    mostrarAviso(avisoConfig, "Hay nombres repetidos: " + [...repetidos].join(", ") + ". Cámbialos para poder empezar.");
    return;
  }

  ocultarAviso(avisoConfig);
  estado.nombresConfig = nombres;
  estado.activos = nombres.map((nombre) => ({ nombre, votos: 0 }));
  estado.eliminados = [];
  estado.ronda = 1;
  empezarTurnosDeRonda();
  estado.pantalla = "ronda";
  guardarEstado();
  dibujar();
  mostrarCorto();
}

function siguienteTurno() {
  if (turnosTerminados()) return;
  elegirSiguienteTurno();
  guardarEstado();
  sonidos.turno();
  dibujar();
}

function irAVotacion() {
  estado.pantalla = "votacion";
  guardarEstado();
  dibujar();
  window.scrollTo(0, 0);
}

function volverARonda() {
  ocultarAviso(avisoVotacion);
  estado.pantalla = "ronda";
  guardarEstado();
  dibujar();
}

function cambiarVotos(jugador, cambio) {
  const antes = jugador.votos;
  jugador.votos = Math.max(0, jugador.votos + cambio);
  if (jugador.votos === antes) return;
  ocultarAviso(avisoVotacion);
  guardarEstado();
  if (cambio > 0) sonidos.voto(); else sonidos.menos();
  dibujarVotacion(cambio > 0 ? jugador : null);
}

// ---------- Cuadro de confirmación propio (sin ventanas del navegador) ----------

let resolverDialogo = null;

function preguntar(texto, textoSi = "SÍ") {
  $("dialogo-texto").textContent = texto;
  $("dialogo-si").textContent = textoSi;
  $("dialogo").hidden = false;
  $("dialogo-si").focus();
  return new Promise((resolver) => { resolverDialogo = resolver; });
}

function responderDialogo(respuesta) {
  if (!resolverDialogo) return;
  $("dialogo").hidden = true;
  const r = resolverDialogo;
  resolverDialogo = null;
  r(respuesta);
}

async function eliminarMasVotado() {
  const maximo = Math.max(...estado.activos.map((j) => j.votos));
  const empatados = estado.activos.filter((j) => j.votos === maximo);

  if (empatados.length > 1) {
    mostrarAviso(
      avisoVotacion,
      "¡EMPATE! " + maximo + " voto(s) entre: " +
      empatados.map((j) => j.nombre).join(", ") +
      ". No se elimina a nadie. Ajusta los votos."
    );
    sonidos.empate();
    return;
  }

  const elegido = empatados[0];
  const ok = await preguntar("¿Eliminar a " + elegido.nombre + " con " + maximo + " voto(s)?", "SÍ, ELIMINAR");
  if (!ok) return;

  ocultarAviso(avisoVotacion);
  const posicion = estado.activos.indexOf(elegido);
  const turnoAntes = JSON.parse(JSON.stringify(estado.turno));
  jugadoresMostrados = estado.activos.length;

  estado.activos.splice(posicion, 1);
  estado.eliminados.push({ nombre: elegido.nombre, ronda: estado.ronda, posicion, turnoAntes });
  estado.activos.forEach((j) => { j.votos = 0; });
  estado.ronda += 1;

  // Ronda nueva: nuevo orden aleatorio de turnos con los que siguen.
  if (estado.activos.length > 1) empezarTurnosDeRonda();

  estado.pantalla = estado.activos.length === 1 ? "ganador" : "ronda";
  guardarEstado();

  // Final: sin "¡FUERA!" ni pantalla del ganador; directo a la batalla y después al ganador.
  if (estado.pantalla === "ganador") {
    jugadoresMostrados = null;
    iniciarBatalla();
    dibujar();
    window.scrollTo(0, 0);
    return;
  }

  dibujar();
  window.scrollTo(0, 0);

  $("mensaje-nombre").textContent = elegido.nombre;
  mensajeFuera.hidden = false;
  sonidos.fuera();
}

function cerrarMensajeFuera() {
  mensajeFuera.hidden = true;
  const ultimo = estado.eliminados[estado.eliminados.length - 1];
  if (estado.pantalla === "ganador") iniciarBatalla();
  else mostrarCorto({ eliminado: ultimo ? ultimo.nombre : "" });
}

// ---------- Pixel art propio: personajes, regalo e iconos (sin emojis) ----------

// Cada sprite es una lista de filas; cada letra es un color de su paleta y "." es transparente.
function pixelSVG(sprite, clase = "") {
  const alto = sprite.filas.length;
  const ancho = sprite.filas[0].length;
  let rects = "";
  sprite.filas.forEach((fila, y) => {
    [...fila].forEach((c, x) => {
      if (c !== "." && sprite.colores[c]) {
        rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + sprite.colores[c] + '"/>';
      }
    });
  });
  return '<svg class="pixel ' + clase + '" viewBox="0 0 ' + ancho + " " + alto +
    '" shape-rendering="crispEdges" aria-hidden="true">' + rects + "</svg>";
}

const SPRITES = {
  // Mundo Hielo: muñeco de nieve con gorro y bufanda
  hielo: {
    colores: { W: "#f4fbff", K: "#111", O: "#ff8a00", R: "#e8372c", B: "#2b4c9b", b: "#6b4423", L: "#9fd3f0" },
    filas: [
      "....BBBB....",
      "....BBBB....",
      "...BBBBBB...",
      "....WWWW....",
      "...WKWWKW...",
      "...WWWOOOO..",
      "....WWWW....",
      "...RRRRRR...",
      "..WWWRWWWW..",
      "b.WWWWKWWW.b",
      ".bWWWWWWWWb.",
      "..WWWWKWWW..",
      "..WWWWWWWW..",
      ".WWWWWWWWWW.",
      ".WWWWKWWWWW.",
      "..LLLLLLLL.."
    ]
  },
  // Galaxia Arcade: alien astronauta
  espacio: {
    colores: { G: "#7dffb0", D: "#1d8a4f", K: "#111", C: "#9be7ff", S: "#e8e8f0", P: "#7b3fe4" },
    filas: [
      ".....D......",
      ".....G......",
      "...CCCCCC...",
      "..CCGGGGCC..",
      "..CGKGGKGC..",
      "..CGGGGGGC..",
      "..CCGDDGCC..",
      "...CCCCCC...",
      "..SSSSSSSS..",
      ".SSPSSSSPSS.",
      ".SS.SSSS.SS.",
      "....SSSS....",
      "....S..S....",
      "...PP..PP..."
    ]
  },
  // Selva Perdida: tucán
  selva: {
    colores: { K: "#1a1a1a", W: "#fffbe6", O: "#ff8a00", Y: "#ffd23f", B: "#3a8dff", R: "#e8372c" },
    filas: [
      "............",
      "...KKKK.....",
      "..KKKKKK....",
      "..KBWKKKOOOO",
      "..KWWKKKOOOR",
      "..KWWWKKYYY.",
      "..KWWWWKK...",
      "..KKWWWKK...",
      "...KKKKKK...",
      "....KKKK....",
      "....Y..Y....",
      "...YY..YY..."
    ]
  },
  // Mansión Fantasma: fantasma con farol
  fantasma: {
    colores: { W: "#eee2ff", K: "#221a33", Y: "#ffd23f", G: "#8a8a99" },
    filas: [
      "....WWWW....",
      "...WWWWWW...",
      "..WWWWWWWW..",
      "..WKKWWKKW..",
      "..WKKWWKKW..",
      "..WWWWWWWW..",
      "..WWWKKWWW..",
      ".WWWWWWWWWW.",
      ".WWWWWWWWWWG",
      ".WWWWWWWWWWG",
      ".WWWWWWWWWYY",
      ".WWWWWWWWWYY",
      ".WWWWWWWWWW.",
      ".WW.WWW.WWW.",
      ".W...W...W.."
    ]
  },
  // Ciudad Neón: robot
  ciber: {
    colores: { M: "#ff2fa0", C: "#00e5ff", D: "#1a0033", Y: "#ffd23f" },
    filas: [
      ".....C......",
      ".....M......",
      "..DDDDDDDD..",
      "..DCCDDCCD..",
      "..DCCDDCCD..",
      "..DDDDDDDD..",
      "..DMMMMMMD..",
      "...DDDDDD...",
      ".MDDDDDDDDM.",
      ".MDCYDDYCDM.",
      ".MDDDDDDDDM.",
      "...DD..DD...",
      "...DD..DD...",
      "..CCC..CCC.."
    ]
  },
  // Premio: regalo navideño (tapa y caja por separado para abrirlo)
  regaloTapa: {
    colores: { R: "#e8372c", r: "#9e1b14", G: "#2fb34a", Y: "#ffc21a" },
    filas: [
      "..YY....YY..",
      "...YY..YY...",
      "....YYYY....",
      "RRRRRGGRRRRR",
      "rrrrrGGrrrrr"
    ]
  },
  regaloCaja: {
    colores: { R: "#e8372c", r: "#9e1b14", G: "#2fb34a", W: "#fff" },
    filas: [
      ".RRRRGGRRRR.",
      ".RWRRGGRRWR.",
      ".GGGGGGGGGG.",
      ".RRRRGGRRRR.",
      ".RRWRGGRWRR.",
      ".rrrrGGrrrr."
    ]
  },
  corazon: {
    colores: { P: "#ff3b6b", W: "#ffd0dc" },
    filas: [".PP.PP.", "PWPPPPP", "PPPPPPP", ".PPPPP.", "..PPP..", "...P..."]
  },
  // Navidad: gorro de Santa, árbol y regalo azul
  gorro: {
    colores: { R: "#e8372c", r: "#b01e16", W: "#ffffff" },
    filas: [
      "......WW..",
      ".....RrWW.",
      "....RRRr..",
      "...RRRRR..",
      "..RRRRRRr.",
      ".WWWWWWWW.",
      "WWWWWWWWWW"
    ]
  },
  arbol: {
    colores: { Y: "#ffd23f", G: "#2fb34a", g: "#1d7a30", R: "#e8372c", B: "#3a8dff", T: "#6b4423", W: "#ffffff" },
    filas: [
      "......Y......",
      ".....YYY.....",
      "......G......",
      ".....GgG.....",
      "....GRGgG....",
      "...WWGGBWW...",
      "....GGgGG....",
      "...GGYGgGR...",
      "..WWGGgGGWW..",
      "...GBGGgRG...",
      "..GGgGGGGgG..",
      ".GGRGGgGYGGG.",
      "WWWWGGGgWWWWW",
      "..GGgBGGGRG..",
      ".GGGGgGGGgGG.",
      "GGYGGGRGgGBGG",
      ".....TTT.....",
      ".....TTT....."
    ]
  },
  regaloRojo: {
    colores: { R: "#e8372c", r: "#9e1b14", G: "#2fb34a", Y: "#ffc21a" },
    filas: [
      "..YY..YY..",
      "...YYYY...",
      "RRRRGGRRRR",
      "rrrrGGrrrr",
      ".RRRGGRRR.",
      ".GGGGGGGG.",
      ".RRRGGRRR.",
      ".rrrGGrrr."
    ]
  },
  regaloAzul: {
    colores: { B: "#3a8dff", b: "#1d4fa0", Y: "#ffc21a", W: "#ffffff" },
    filas: [
      "..WW..WW..",
      "...WWWW...",
      "BBBBYYBBBB",
      "bbbbYYbbbb",
      ".BBBYYBBB.",
      ".YYYYYYYY.",
      ".BBBYYBBB.",
      ".bbbYYbbb."
    ]
  },
  iconoMusica: {
    colores: { K: "#111" },
    filas: ["...KKKKK", "...K...K", "...K...K", "...K...K", ".KKK.KKK", "KKKK.KKK", "KKKK.KKK", ".KK...K."]
  },
  iconoSonido: {
    colores: { K: "#111" },
    filas: ["....K....", "...KK..K.", "KKKKK.K..", "KKKKK.K.K", "KKKKK.K.K", "KKKKK.K..", "...KK..K.", "....K...."]
  },
  iconoSilencio: {
    colores: { K: "#111", R: "#e8372c" },
    filas: ["....K....", "...KK....", "KKKKK.R.R", "KKKKK..R.", "KKKKK.R.R", "KKKKK....", "...KK....", "....K...."]
  },
  iconoPantalla: {
    colores: { K: "#111" },
    filas: ["KKK..KKK", "K......K", "K......K", "........", "........", "K......K", "K......K", "KKK..KKK"]
  }
};

// ---------- Tops: Calavera Crack (10, 5, 3, 2) y mundos de videojuego (9, 8, 7, 6, 4) ----------

const TEMAS_TOP = {
  10: { tipo: "jefe", top: "¡TOP 10!", titulo: "CASTILLO CALAVERA", frase: "LA CALAVERA CRACK DESPIERTA" },
  9:  { tipo: "hielo", top: "¡TOP 9!", titulo: "MUNDO HIELO", frase: "EL HOMBRE DE NIEVE TE VIGILA" },
  8:  { tipo: "espacio", top: "¡TOP 8!", titulo: "GALAXIA ARCADE", frase: "EL ALIEN QUIERE TU CEREBRO" },
  7:  { tipo: "selva", top: "¡TOP 7!", titulo: "SELVA PERDIDA", frase: "EL TUCAN SABE TODAS LAS RESPUESTAS" },
  6:  { tipo: "fantasma", top: "¡TOP 6!", titulo: "MANSION FANTASMA", frase: "ALGO TE ESTA MIRANDO..." },
  5:  { tipo: "jefe", top: "¡TOP 5!", titulo: "CASTILLO CALAVERA", frase: "EL CASTILLO EMPIEZA A ARDER" },
  4:  { tipo: "ciber", top: "¡TOP 4!", titulo: "CIUDAD NEON", frase: "EL ROBOT YA CALCULO QUIEN SE VA" },
  3:  { tipo: "jefe", top: "¡TOP 3!", titulo: "CASTILLO CALAVERA", frase: "NADIE SALE VIVO DE AQUI" },
  2:  { tipo: "final", top: "¡GRAN FINAL!", titulo: "TRONO DE LA CALAVERA", frase: "SOLO UNO SALDRA CON VIDA" }
};
const TIPOS_MUNDO = ["hielo", "espacio", "selva", "fantasma", "ciber"];

// Vista previa desde la portada; no toca la partida.
let vistaPreviaJefe = null;

// Tras eliminar, el mundo anterior se queda puesto hasta que termina el corto de transición.
let jugadoresMostrados = null;

function jugadoresEnPantalla() {
  return jugadoresMostrados !== null ? jugadoresMostrados : estado.activos.length;
}

function temaActual() {
  if (vistaPreviaJefe) return TEMAS_TOP[vistaPreviaJefe];
  const enJuego = estado.pantalla === "ronda" || estado.pantalla === "votacion";
  return enJuego ? TEMAS_TOP[jugadoresEnPantalla()] || null : null;
}

function esCastillo(tema) {
  return Boolean(tema && (tema.tipo === "jefe" || tema.tipo === "final"));
}

// Calavera Crack: villano original en pixel art (calavera con corona).
const CALAVERA_SVG =
  '<svg class="calavera" viewBox="0 0 14 13" shape-rendering="crispEdges" aria-hidden="true">' +
  '<rect x="3" y="0" width="1" height="1" fill="#ffc21a"/><rect x="6" y="0" width="2" height="1" fill="#ffc21a"/>' +
  '<rect x="10" y="0" width="1" height="1" fill="#ffc21a"/><rect x="3" y="1" width="8" height="2" fill="#ffc21a"/>' +
  '<rect x="6" y="1" width="2" height="1" fill="#e8372c"/><rect x="4" y="2" width="1" height="1" fill="#2fb34a"/>' +
  '<rect x="9" y="2" width="1" height="1" fill="#2fb34a"/>' +
  '<rect x="3" y="3" width="8" height="1" fill="#f4f0e6"/><rect x="2" y="4" width="10" height="5" fill="#f4f0e6"/>' +
  '<rect x="3" y="9" width="8" height="1" fill="#f4f0e6"/>' +
  '<rect x="4" y="5" width="2" height="2" fill="#111"/><rect x="8" y="5" width="2" height="2" fill="#111"/>' +
  '<rect x="5" y="6" width="1" height="1" fill="#ff3b2f"/><rect x="8" y="6" width="1" height="1" fill="#ff3b2f"/>' +
  '<rect x="6" y="7" width="2" height="1" fill="#111"/>' +
  '<rect x="4" y="9" width="1" height="1" fill="#111"/><rect x="6" y="9" width="1" height="1" fill="#111"/>' +
  '<rect x="8" y="9" width="1" height="1" fill="#111"/>' +
  '<g class="calavera-mandibula"><rect x="3" y="10" width="8" height="1" fill="#f4f0e6"/>' +
  '<rect x="4" y="11" width="6" height="1" fill="#f4f0e6"/><rect x="5" y="10" width="1" height="1" fill="#111"/>' +
  '<rect x="7" y="10" width="1" height="1" fill="#111"/><rect x="9" y="10" width="1" height="1" fill="#111"/></g>' +
  '</svg>';

// Pone un gorro de Santa encima de un sprite (temática navideña).
function conGorro(svg) {
  return '<div class="con-gorro">' + pixelSVG(SPRITES.gorro, "gorro") + svg + "</div>";
}

function iconoTema(tema) {
  // Sin gorro en el cartel y en la transición (allí se deformaba y tapaba el corto).
  return esCastillo(tema) ? CALAVERA_SVG : pixelSVG(SPRITES[tema.tipo], "personaje");
}

function dibujarTema() {
  const tema = temaActual();
  const body = document.body;
  body.classList.toggle("modo-jefe", esCastillo(tema));
  body.classList.toggle("modo-final", Boolean(tema && tema.tipo === "final"));
  body.classList.toggle("modo-mundo", Boolean(tema && !esCastillo(tema)));
  TIPOS_MUNDO.forEach((t) => body.classList.toggle("tema-" + t, Boolean(tema && tema.tipo === t)));
  // Personaje del mundo paseando por el escenario
  const personaje = $("personaje-mundo");
  const tipoPersonaje = tema && !esCastillo(tema) ? tema.tipo : "";
  if (personaje.dataset.tipo !== tipoPersonaje) {
    personaje.innerHTML = tipoPersonaje ? conGorro(pixelSVG(SPRITES[tipoPersonaje], "personaje")) : "";
    personaje.dataset.tipo = tipoPersonaje;
  }
  $("btn-salir-vista").hidden = !vistaPreviaJefe;

  const banner = $("banner-jefe");
  banner.hidden = !tema;
  if (tema) {
    if (banner.dataset.tipo !== tema.tipo) {
      $("banner-icono").innerHTML = iconoTema(tema);
      banner.dataset.tipo = tema.tipo;
    }
    $("banner-jefe-top").textContent = tema.top;
    $("banner-jefe-frase").textContent = tema.titulo + ": " + tema.frase;
  }
}

// ---------- Navidad en todos los escenarios ----------
(function decorarNavidad() {
  // Nevada suave por encima de todo
  const nevada = document.querySelector(".nevada");
  for (let i = 0; i < 36; i++) {
    const c = document.createElement("span");
    c.style.setProperty("--x", Math.random() * 100 + "vw");
    c.style.setProperty("--t", 4 + Math.random() * 3 + "px");
    c.style.setProperty("--dur", 7 + Math.random() * 8 + "s");
    c.style.setProperty("--retraso", -Math.random() * 15 + "s");
    c.style.setProperty("--viento", (Math.random() * 80 - 40) + "px");
    nevada.append(c);
  }
  // Árbol de Navidad y regalos sobre el suelo
  document.getElementById("arbol-navidad").innerHTML = pixelSVG(SPRITES.arbol, "arbol");
  document.getElementById("regalo-suelo-1").innerHTML = pixelSVG(SPRITES.regaloRojo);
  document.getElementById("regalo-suelo-2").innerHTML = pixelSVG(SPRITES.regaloAzul);
  // Pantalla del ganador: regalo entre dos árboles
  document.getElementById("ganador-arbol-1").innerHTML = pixelSVG(SPRITES.arbol);
  document.getElementById("ganador-arbol-2").innerHTML = pixelSVG(SPRITES.arbol);
  document.getElementById("ganador-regalo").innerHTML = pixelSVG(SPRITES.regaloRojo);
  // Gorro de Santa para Navi
  document.querySelector(".navi-salto").insertAdjacentHTML("afterbegin", pixelSVG(SPRITES.gorro, "gorro gorro-navi"));
})();

// Partículas del decorado (copos, estrellas, hojas, fantasmas, neones).
(function crearParticulas() {
  const caja = document.querySelector(".particulas");
  for (let i = 0; i < 14; i++) {
    const p = document.createElement("span");
    p.className = "particula";
    p.style.setProperty("--x", Math.random() * 100 + "vw");
    p.style.setProperty("--y", Math.random() * 70 + "vh");
    p.style.setProperty("--dur", 5 + Math.random() * 7 + "s");
    p.style.setProperty("--retraso", -Math.random() * 12 + "s");
    caja.append(p);
  }
})();

// ---------- Corto de transición entre rondas ----------

let temporizadorCorto = null;

// opciones (solo para la vista previa): { tema, ronda, quedan }
function mostrarCorto(opciones = {}) {
  const corto = $("corto");
  const tema = "tema" in opciones ? opciones.tema : TEMAS_TOP[estado.activos.length] || null;
  const ronda = opciones.ronda || estado.ronda;
  const quedan = opciones.quedan || estado.activos.length;
  const esJefe = esCastillo(tema);
  const esFinal = Boolean(tema && tema.tipo === "final");
  const finalistas = opciones.finalistas || estado.activos.map((j) => j.nombre);
  $("corto-vs").hidden = !esFinal;
  if (esFinal) {
    $("corto-vs-a").textContent = finalistas[0] || "";
    $("corto-vs-b").textContent = finalistas[1] || "";
  }

  $("corto-ronda").textContent = "RONDA " + ronda;
  $("corto-quedan").textContent = "QUEDAN " + quedan + " JUGADORES";
  $("corto-top").textContent = tema ? tema.top : "";
  $("corto-top").hidden = !tema;
  $("corto-mundo").textContent = tema ? tema.titulo : "";
  $("corto-mundo").hidden = !tema;
  $("corto-calavera").innerHTML = tema ? iconoTema(tema) : "";
  const burla = opciones.eliminado ? despedidaPara(opciones.eliminado) : "";
  $("corto-burla").textContent = burla;
  $("corto-burla").hidden = !burla;
  corto.className = "corto" + (esJefe ? " corto-jefe" : "") + (esFinal ? " corto-final" : "") +
    (tema && !esJefe ? " corto-mundo corto-tema-" + tema.tipo : "");

  // Reiniciar las animaciones cada vez que aparece.
  corto.hidden = false;
  void corto.offsetWidth;
  corto.classList.add("activo");
  ajustarCorto();

  cortoVisible = true;
  actualizarMusica();
  if (esJefe) sonidos.cortoJefe(); else sonidos.corto();

  clearTimeout(temporizadorCorto);
  temporizadorCorto = setTimeout(cerrarCorto, esFinal ? 7500 : burla ? 6500 : 4000);
}

// Reduce el contenido del corto si no cabe en la pantalla (para que nunca se corte).
function ajustarCorto() {
  const contenido = document.querySelector(".corto-contenido");
  contenido.style.transform = "";
  const alto = contenido.scrollHeight;
  const disponible = window.innerHeight - 40;
  if (alto > disponible) contenido.style.transform = "scale(" + (disponible / alto).toFixed(3) + ")";
}
window.addEventListener("resize", () => { if (!$("corto").hidden) ajustarCorto(); });

function cerrarCorto() {
  clearTimeout(temporizadorCorto);
  $("corto").hidden = true;
  cortoVisible = false;
  // Ahora sí: se pasa al mundo de la ronda nueva.
  if (jugadoresMostrados !== null) {
    jugadoresMostrados = null;
    dibujar();
  }
  actualizarMusica();
}

// ---------- Batalla final: el ganador contra el 2.º lugar ----------

let temporizadoresBatalla = [];
let batallaMostrada = false;

function pararBatalla() {
  temporizadoresBatalla.forEach(clearTimeout);
  temporizadoresBatalla = [];
  batallaEnCurso = false;
  $("batalla-capa").hidden = true;
}

// Cerrar la batalla (botón CONTINUAR): se ve la pantalla del ganador con su música.
function cerrarBatalla() {
  const estabaEnCurso = batallaEnCurso;
  pararBatalla();
  actualizarMusica();
  if (estabaEnCurso) sonidos.ganador();
}

// El escenario mide 480 × 320 y se amplía para llenar la pantalla.
function ajustarEscalaBatalla() {
  const escala = Math.min(window.innerWidth / 480, (window.innerHeight - 90) / 320);
  $("batalla").style.zoom = Math.max(0.5, escala).toFixed(3);
}
window.addEventListener("resize", ajustarEscalaBatalla);

function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function iniciarBatalla() {
  pararBatalla();
  batallaMostrada = true;
  jugadoresMostrados = null;
  const ganador = estado.activos[0] ? estado.activos[0].nombre : "";
  const ultimo = estado.eliminados[estado.eliminados.length - 1];
  // Greta nunca hace de villana: si queda 2.ª, el villano es la Calavera y ella recibe una mención.
  const segundaEsGreta = Boolean(ultimo && esGreta(ultimo.nombre));
  const villano = ultimo && !segundaEsGreta ? ultimo.nombre : "LA CALAVERA";
  $("mencion-greta").hidden = !segundaEsGreta;
  $("mencion-greta").textContent = segundaEsGreta ? "2DO LUGAR: " + capitalizar(ultimo.nombre) + " · MEGA CRACK" : "";

  $("batalla-heroe-nombre").textContent = ganador;
  $("batalla-villano-nombre").textContent = villano;
  $("batalla-vida-nombre").textContent = villano;
  $("batalla-final").innerHTML = "";
  $("batalla-final").append(
    document.createTextNode("¡" + ganador + " DERROTO A " + villano + "!"),
    document.createElement("br"),
    document.createTextNode("Y SE LLEVA EL REGALO DE NAVIDAD")
  );
  const heroe = $("batalla-heroe-cuerpo");
  if (!heroe.firstChild) heroe.innerHTML = conGorro(document.querySelector(".navi-sprite").outerHTML);
  if (!$("batalla-villano-cuerpo").firstChild) $("batalla-villano-cuerpo").innerHTML = CALAVERA_SVG;
  if (!$("batalla-regalo-tapa").firstChild) {
    $("batalla-regalo-tapa").innerHTML = pixelSVG(SPRITES.regaloTapa);
    $("batalla-regalo-caja").innerHTML = pixelSVG(SPRITES.regaloCaja);
    $("batalla-corazon").innerHTML = pixelSVG(SPRITES.corazon);
  }
  $("batalla-vs-a").textContent = ganador;
  $("batalla-vs-b").textContent = villano;
  $("batalla-super").textContent = "¡SUPER " + ganador + "!";

  $("batalla-capa").hidden = false;
  ajustarEscalaBatalla();
  const batalla = $("batalla");
  batalla.classList.remove("activa");
  void batalla.offsetWidth;
  batalla.classList.add("activa");

  batallaEnCurso = true;
  actualizarMusica();
  // Línea de tiempo de 16 s (debe coincidir con style.css).
  const en = (seg, fn) => temporizadoresBatalla.push(setTimeout(fn, seg * 1000));
  en(0.2, sonidos.cortoJefe);
  [2.9, 8.6].forEach((t) => en(t, sonidos.rugido));
  [3.84, 5.12, 6.4, 7.68].forEach((t) => en(t, sonidos.fuego));
  [4.8, 6.08, 7.36, 10.56, 11.52].forEach((t) => en(t, sonidos.golpe));
  en(9.7, sonidos.poder);
  en(12.5, sonidos.explosion);
  en(14.4, sonidos.regalo);
  en(15.5, () => {
    batallaEnCurso = false;
    actualizarMusica();
    sonidos.ganador();
  });
  en(19, cerrarBatalla);
}

function deshacerEliminacion() {
  const ultimo = estado.eliminados.pop();
  if (!ultimo) return;
  pararBatalla();
  batallaMostrada = false;
  jugadoresMostrados = null;

  ocultarAviso(avisoVotacion);
  estado.activos.splice(ultimo.posicion, 0, { nombre: ultimo.nombre, votos: 0 });
  estado.activos.forEach((j) => { j.votos = 0; });
  estado.ronda = ultimo.ronda;
  if (ultimo.turnoAntes) estado.turno = ultimo.turnoAntes;
  estado.pantalla = "votacion";
  guardarEstado();
  sonidos.menos();
  dibujar();
}

async function reiniciarJuego() {
  const ok = await preguntar("¿Reiniciar el juego? Se pierde la partida actual y vuelven los 18 jugadores.", "SÍ, REINICIAR");
  if (!ok) return;

  ocultarAviso(avisoVotacion);
  ocultarAviso(avisoConfig);
  pararBatalla();
  batallaMostrada = false;
  jugadoresMostrados = null;
  // Siempre vuelven los 18 jugadores originales
  estado = estadoInicial(NOMBRES_INICIALES);
  guardarEstado();
  dibujar();
  window.scrollTo(0, 0);
}

function cambiarSonido() {
  sonidoActivo = !sonidoActivo;
  localStorage.setItem(CLAVE_SONIDO, sonidoActivo ? "si" : "no");
  dibujar();
  sonidos.turno();
}

function alternarPantallaCompleta() {
  const doc = document;
  const activa = doc.fullscreenElement || doc.webkitFullscreenElement;
  try {
    if (activa) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    else {
      const el = doc.documentElement;
      (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    }
  } catch (e) {
    // Algunos móviles (iPhone) no permiten pantalla completa en páginas web.
  }
}

function cambiarMusica() {
  musicaActiva = !musicaActiva;
  hayInteraccion = true;
  localStorage.setItem(CLAVE_MUSICA, musicaActiva ? "si" : "no");
  dibujar();
}

// ---------- Actualización automática ----------
// Cada vez que se publica una versión nueva se sube el número aquí y en version.json.
// La web revisa cada minuto (y al volver a la pestaña) y, si hay una nueva, muestra el botón ACTUALIZAR.
const VERSION_APP = 19;

async function buscarActualizacion() {
  try {
    const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version > VERSION_APP) {
      const aviso = $("aviso-actualizar");
      aviso.dataset.version = version;
      aviso.hidden = false;
    }
  } catch (e) {
    // Sin internet o abierto como archivo: no pasa nada.
  }
}

function actualizarAhora() {
  const version = $("aviso-actualizar").dataset.version || Date.now();
  // La partida está guardada, así que recargar no la pierde.
  location.replace(location.pathname + "?v=" + version);
}

setInterval(buscarActualizacion, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) buscarActualizacion(); });
buscarActualizacion();

// ---------- Botones ----------

$("btn-anadir").addEventListener("click", anadirJugador);
$("btn-restaurar").addEventListener("click", restaurarJugadores);
$("btn-actualizar").addEventListener("click", actualizarAhora);
$("btn-empezar").addEventListener("click", empezarJuego);
$("btn-siguiente").addEventListener("click", siguienteTurno);
$("btn-votar").addEventListener("click", irAVotacion);
$("btn-volver").addEventListener("click", volverARonda);
$("btn-eliminar").addEventListener("click", eliminarMasVotado);
$("btn-deshacer").addEventListener("click", deshacerEliminacion);
$("btn-reiniciar").addEventListener("click", reiniciarJuego);
$("btn-sonido").addEventListener("click", cambiarSonido);
$("btn-musica").addEventListener("click", cambiarMusica);
mensajeFuera.addEventListener("click", cerrarMensajeFuera);
$("corto").addEventListener("click", cerrarCorto);
$("btn-ver-corto").addEventListener("click", verCorto);
$("btn-ver-corto-jefe").addEventListener("click", verCortoJefe);
$("btn-ver-ronda-jefe").addEventListener("click", verRondaJefe);
$("btn-salir-vista").addEventListener("click", salirVistaPrevia);
$("btn-repetir-batalla").addEventListener("click", iniciarBatalla);
$("btn-batalla-repetir").addEventListener("click", iniciarBatalla);
$("btn-batalla-cerrar").addEventListener("click", cerrarBatalla);
$("btn-pantalla").addEventListener("click", alternarPantallaCompleta);
$("btn-pantalla").innerHTML = pixelSVG(SPRITES.iconoPantalla, "icono");
$("btn-musica").innerHTML = pixelSVG(SPRITES.iconoMusica, "icono");
$("dialogo-si").addEventListener("click", () => responderDialogo(true));
$("dialogo-no").addEventListener("click", () => responderDialogo(false));
document.addEventListener("keydown", (e) => {
  if ($("dialogo").hidden) return;
  if (e.key === "Escape") responderDialogo(false);
});

// Letras de "TRIVIA MEGA CRACK" del corto, cada una con su color y su retraso de salto.
["TRIVIA", "MEGA CRACK"].forEach((linea, l) => {
  const p = document.createElement("p");
  p.className = "corto-linea";
  [...linea].forEach((letra, i) => {
    const s = document.createElement("span");
    s.className = "corto-letra color-" + ((i + l) % 4);
    s.textContent = letra === " " ? " " : letra;
    s.style.animationDelay = (l * 0.35 + i * 0.06) + "s";
    p.append(s);
  });
  $("corto-titulo").append(p);
});

dibujar();
