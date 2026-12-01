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

// Notas en número MIDI (60 = Do central); 0 = silencio. Cada paso es una corchea.
const PISTAS = {
  ronda: {
    tempo: 138,
    melodia: [
      72, 0, 76, 79, 77, 76, 74, 0, 71, 0, 74, 77, 76, 74, 72, 0,
      69, 72, 76, 0, 74, 72, 71, 72, 74, 0, 79, 0, 77, 76, 74, 0
    ],
    bajo: [
      48, 0, 55, 0, 48, 0, 55, 0, 43, 0, 50, 0, 43, 0, 50, 0,
      45, 0, 52, 0, 45, 0, 52, 0, 41, 0, 48, 0, 43, 0, 50, 0
    ]
  },
  votacion: {
    tempo: 100,
    melodia: [69, 0, 0, 72, 0, 71, 0, 0, 68, 0, 0, 71, 0, 69, 0, 0],
    bajo:    [45, 45, 45, 45, 45, 45, 45, 45, 40, 40, 40, 40, 40, 40, 40, 40]
  },
  // Rondas jefe (top 10, 5, 3 y 2): épica, rápida y en menor.
  jefe: {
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
  ganador: {
    tempo: 156,
    melodia: [72, 76, 79, 84, 0, 79, 84, 0, 77, 81, 84, 89, 0, 84, 86, 0],
    bajo:    [48, 0, 48, 0, 48, 0, 48, 0, 53, 0, 53, 0, 55, 0, 55, 0]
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

// Programa las notas que tocan en los próximos 0,2 s.
function programarMusica() {
  const pista = PISTAS[musica.pista];
  if (!pista) return;
  const corchea = 60 / pista.tempo / 2;
  while (musica.siguiente < audio.currentTime + 0.2) {
    const i = musica.paso % pista.melodia.length;
    if (pista.melodia[i]) notaMusica(pista.melodia[i], musica.siguiente, corchea * 0.9, "square", 0.06);
    const b = pista.bajo[i % pista.bajo.length];
    if (b) notaMusica(b, musica.siguiente, corchea * 0.95, "triangle", 0.14);
    // Golpe de tambor (pitido grave corto) en cada tiempo, solo en las pistas que lo llevan.
    if (pista.tambor && i % 2 === 0) notaMusica(i % 8 === 0 ? 36 : 31, musica.siguiente, 0.06, "square", 0.05);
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

function actualizarMusica(forzar = false) {
  const deseada = !musicaActiva || !hayInteraccion || cortoVisible ? null
    : esRondaJefe() ? "jefe"
    : estado.pantalla === "votacion" ? "votacion"
    : estado.pantalla === "ganador" ? "ganador"
    : "ronda";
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

const PIROPOS = [
  "{n}, la mente más brillante de esta sala. Adelante, reina.",
  "Turno de {n}. Los demás, tomen apuntes.",
  "{n}, tú no necesitas suerte: tienes cerebro.",
  "Con ustedes, {n}: la verdadera ganadora moral.",
  "{n}, ilumínanos con tu sabiduría.",
  "{n}, el resto juega; tú das cátedra.",
  "Le toca a {n}. Por fin alguien que sabe.",
  "{n}, si todos fueran como tú, este juego no tendría chiste."
];

function esGreta(nombre) {
  return nombre.trim().toLowerCase() === "greta";
}

// Elige una frase al azar sin repetir hasta agotar la lista.
function fraseParaTurno(nombre) {
  const lista = esGreta(nombre) ? PIROPOS : BURLAS;
  const clave = esGreta(nombre) ? "bolsaPiropos" : "bolsaBurlas";
  if (!Array.isArray(estado[clave]) || estado[clave].length === 0) {
    estado[clave] = barajar(lista.map((_, i) => i));
  }
  const indice = estado[clave].shift();
  return lista[indice].replaceAll("{n}", nombre);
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
  $("btn-sonido").textContent = sonidoActivo ? "🔊" : "🔇";
  $("btn-musica").classList.toggle("apagado", !musicaActiva);
  dibujarJefe();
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

    const quitar = crearBoton("✕", "", () => {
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

function dibujarRonda() {
  $("ronda-numero").textContent = "RONDA " + estado.ronda;
  $("ronda-jugadores").textContent = "JUGADORES: " + estado.activos.length;
  const terminados = turnosTerminados();
  $("turno-nombre").textContent = terminados ? "¡YA JUGARON TODOS!" : (estado.turno.actual || "—");
  $("turno-quedan").textContent = terminados ? "" : "QUEDAN: " + estado.turno.bolsa.length;
  $("turno-frase").textContent = terminados ? "" : (estado.turno.frase || "");
  $("turno-frase").hidden = terminados || !estado.turno.frase;
  $("btn-siguiente").disabled = terminados;
  $("btn-siguiente").textContent = estado.turno.bolsa.length === 0 && !terminados
    ? "FIN DE TURNOS ▶" : "SIGUIENTE TURNO ▶";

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
  const ganador = estado.activos[0];
  $("nombre-ganador").textContent = ganador ? ganador.nombre : "";

  const estrellas = $("estrellas");
  estrellas.innerHTML = "";
  for (let i = 0; i < 18; i++) {
    const s = document.createElement("span");
    s.className = "estrella";
    s.textContent = "★";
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

function anadirJugador() {
  estado.nombresConfig.push("");
  guardarEstado();
  dibujar();
  const campos = listaNombres.querySelectorAll("input");
  if (campos.length) campos[campos.length - 1].focus();
}

// ---------- Vista previa de efectos (portada) ----------

function verCorto() {
  mostrarCorto({ jefe: null, ronda: 1, quedan: estado.nombresConfig.length });
}

function verCortoJefe() {
  mostrarCorto({ jefe: RONDAS_JEFE[10], ronda: 9, quedan: 10 });
}

// Cada pulsación pasa al siguiente: top 10 → top 5 → top 3 → final.
function verRondaJefe() {
  const orden = [10, 5, 3, 2];
  const i = orden.indexOf(vistaPreviaJefe);
  vistaPreviaJefe = orden[(i + 1) % orden.length];
  $("btn-ver-ronda-jefe").textContent = "VER RONDA JEFE (" + RONDAS_JEFE[vistaPreviaJefe].top + ")";
  dibujar();
  window.scrollTo(0, 0);
}

function salirVistaPrevia() {
  vistaPreviaJefe = null;
  $("btn-ver-ronda-jefe").textContent = "VER RONDA JEFE";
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

function eliminarMasVotado() {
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
  const ok = confirm("¿Eliminar a " + elegido.nombre + " con " + maximo + " voto(s)?");
  if (!ok) return;

  ocultarAviso(avisoVotacion);
  const posicion = estado.activos.indexOf(elegido);
  const turnoAntes = JSON.parse(JSON.stringify(estado.turno));

  estado.activos.splice(posicion, 1);
  estado.eliminados.push({ nombre: elegido.nombre, ronda: estado.ronda, posicion, turnoAntes });
  estado.activos.forEach((j) => { j.votos = 0; });
  estado.ronda += 1;

  // Ronda nueva: nuevo orden aleatorio de turnos con los que siguen.
  if (estado.activos.length > 1) empezarTurnosDeRonda();

  estado.pantalla = estado.activos.length === 1 ? "ganador" : "ronda";
  guardarEstado();
  dibujar();
  window.scrollTo(0, 0);

  $("mensaje-nombre").textContent = elegido.nombre;
  mensajeFuera.hidden = false;
  sonidos.fuera();
}

function cerrarMensajeFuera() {
  mensajeFuera.hidden = true;
  if (estado.pantalla === "ganador") sonidos.ganador();
  else mostrarCorto();
}

// ---------- Rondas jefe (Calavera Crack) ----------

const RONDAS_JEFE = {
  10: { top: "¡TOP 10!", frase: "LA CALAVERA CRACK DESPIERTA" },
  5:  { top: "¡TOP 5!",  frase: "EL CASTILLO EMPIEZA A ARDER" },
  3:  { top: "¡TOP 3!",  frase: "NADIE SALE VIVO DE AQUÍ" },
  2:  { top: "¡GRAN FINAL!", frase: "CARA A CARA CON LA CALAVERA" }
};

// Vista previa desde la portada (10, 5, 3 o 2); no toca la partida.
let vistaPreviaJefe = null;

function jefeActual() {
  if (vistaPreviaJefe) return RONDAS_JEFE[vistaPreviaJefe];
  const enJuego = estado.pantalla === "ronda" || estado.pantalla === "votacion";
  return enJuego ? RONDAS_JEFE[estado.activos.length] || null : null;
}

function esRondaJefe() {
  return Boolean(jefeActual());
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

function dibujarJefe() {
  const jefe = jefeActual();
  document.body.classList.toggle("modo-jefe", Boolean(jefe));
  $("btn-salir-vista").hidden = !vistaPreviaJefe;
  const banner = $("banner-jefe");
  banner.hidden = !jefe;
  if (jefe) {
    if (!banner.querySelector(".calavera")) banner.insertAdjacentHTML("afterbegin", CALAVERA_SVG);
    $("banner-jefe-top").textContent = jefe.top;
    $("banner-jefe-frase").textContent = jefe.frase;
  }
}

// ---------- Corto de transición entre rondas ----------

let temporizadorCorto = null;

// opciones (solo para la vista previa): { jefe, ronda, quedan }
function mostrarCorto(opciones = {}) {
  const corto = $("corto");
  const jefe = "jefe" in opciones ? opciones.jefe : RONDAS_JEFE[estado.activos.length];
  const ronda = opciones.ronda || estado.ronda;
  const quedan = opciones.quedan || estado.activos.length;

  $("corto-ronda").textContent = "RONDA " + ronda;
  $("corto-quedan").textContent = "QUEDAN " + quedan + " JUGADORES";
  $("corto-top").textContent = jefe ? jefe.top : "";
  $("corto-top").hidden = !jefe;
  $("corto-calavera").innerHTML = jefe ? CALAVERA_SVG : "";
  corto.classList.toggle("corto-jefe", Boolean(jefe));

  // Reiniciar las animaciones cada vez que aparece.
  corto.classList.remove("activo");
  corto.hidden = false;
  void corto.offsetWidth;
  corto.classList.add("activo");

  cortoVisible = true;
  actualizarMusica();
  if (jefe) sonidos.cortoJefe(); else sonidos.corto();

  clearTimeout(temporizadorCorto);
  temporizadorCorto = setTimeout(cerrarCorto, 4000);
}

function cerrarCorto() {
  clearTimeout(temporizadorCorto);
  $("corto").hidden = true;
  cortoVisible = false;
  actualizarMusica();
}

function deshacerEliminacion() {
  const ultimo = estado.eliminados.pop();
  if (!ultimo) return;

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

function reiniciarJuego() {
  const ok = confirm("¿Seguro que quieres reiniciar el juego? Se perderá la partida actual (los nombres se conservan).");
  if (!ok) return;

  ocultarAviso(avisoVotacion);
  ocultarAviso(avisoConfig);
  estado = estadoInicial(estado.nombresConfig);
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

function cambiarMusica() {
  musicaActiva = !musicaActiva;
  hayInteraccion = true;
  localStorage.setItem(CLAVE_MUSICA, musicaActiva ? "si" : "no");
  dibujar();
}

// ---------- Botones ----------

$("btn-anadir").addEventListener("click", anadirJugador);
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
