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

function tono(frecuencia, inicio, duracion, tipo = "square", volumen = 0.12, frecuenciaFinal = null) {
  if (!sonidoActivo) return;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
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
  ganador() {
    const notas = [[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3], [784, 0.12], [1047, 0.6]];
    let t = 0;
    notas.forEach(([f, d]) => { tono(f, t, d, "square", 0.1); t += d + 0.02; });
  }
};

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
  $("btn-sonido").textContent = sonidoActivo ? "🔊" : "🔇";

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

function empezarJuego() {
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
  sonidos.empezar();
  dibujar();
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
mensajeFuera.addEventListener("click", cerrarMensajeFuera);

dibujar();
