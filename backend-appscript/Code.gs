/**
 * ============================================================================
 * BACKEND — PLATAFORMA DE EVALUACIÓN UNIVERSITARIA (Google Apps Script)
 * ============================================================================
 * Recibe los envíos de la app web (doPost), auto-corrige las respuestas
 * contra la hoja "claves", ofrece un panel docente (doGet ?panel=1&clave=...)
 * y envía rúbricas formativas por correo.
 *
 * Hojas de cálculo utilizadas (se crean con setup()):
 *   - envios    : una fila por envío de estudiante.
 *   - items     : una fila por ítem respondido (detalle explotado).
 *   - claves    : pauta de corrección (itemId, esperada, aceptables, puntos).
 *   - rubricas  : registro de rúbricas enviadas por correo.
 * ============================================================================
 */

// ===================== CONFIGURACIÓN GENERAL =====================

var CONFIG = {
  CURSO: 'Evaluación por casos',
  ASIGNATURA: 'Asignatura (edítame en CONFIG)',
  PUNTOS_TOTAL: 60,        // 2 casos x 30 puntos
  PUNTOS_POR_CASO: 30,
  PUNTOS_APROBACION: 36,   // 60% de 60 → nota 4,0
  NOTA_APROBACION: 4.0,
  PAUSA_CORREOS_MS: 1200   // pausa entre correos masivos (cuota MailApp)
};

var HOJAS = {
  ENVIOS: 'envios',
  ITEMS: 'items',
  CLAVES: 'claves',
  RUBRICAS: 'rubricas'
};

// Orden fijo de columnas de cada hoja (la primera fila es la cabecera).
var CABECERAS = {
  envios: ['envioId', 'timestampRecepcion', 'nombre', 'email', 'casos',
    'inicioISO', 'duracionSeg', 'numSalidas', 'detalleSalidas',
    'puntajeAuto', 'puntajeFinal', 'estadoRevision', 'estadoRubrica', 'rawJSON'],
  items: ['envioId', 'itemId', 'caso', 'seccion', 'modelo',
    'respuestaEstudiante', 'esperada', 'aceptables', 'tipo', 'puntosMax',
    'autoEstado', 'decision', 'comentario', 'puntosOtorgados'],
  claves: ['itemId', 'caso', 'seccion', 'modelo', 'esperada', 'aceptables',
    'tipo', 'puntos'],
  rubricas: ['envioId', 'fecha', 'destinatario', 'puntaje', 'nota']
};

// ---- Clave docente (se guarda en Propiedades del script) ----
var PROP_CLAVE_DOCENTE = 'CLAVE_DOCENTE';
var CLAVE_DOCENTE_INICIAL = 'cambia-esta-clave'; // edítala antes de ejecutar configurarClave()

// ---- Claves de corrección (pegar aquí el JSON definitivo cuando llegue) ----
// Formato: arreglo de objetos, por ejemplo:
// [
//   {"itemId":"c3-l1-e1","caso":"c3","seccion":"lectura","modelo":"Déficit",
//    "esperada":"déficit","aceptables":"deficit de atencion|falta","tipo":"directo","puntos":2},
//   ...
// ]
var CLAVES_JSON = '[{"itemId":"c1-f1","caso":1,"seccion":"ficha","modelo":"Edad","esperada":"41 años","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c1-f2","caso":1,"seccion":"ficha","modelo":"Dispositivo estatal que certifica su condición ante el Estado","esperada":"La COMPIN (certificado de discapacidad / comisión de medicina preventiva e invalidez)","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c1-f3","caso":1,"seccion":"ficha","modelo":"Resultado de su primera postulación a la pensión","esperada":"Rechazada: la comisión estimó un porcentaje de incapacidad insuficiente","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c1-f4","caso":1,"seccion":"ficha","modelo":"Barrera que le impidió votar","esperada":"Los tres escalones del local de votación (sin acceso alternativo)","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c1-f5","caso":1,"seccion":"ficha","modelo":"Momento histórico en que se inscribe la certificación médica como puerta de acceso a los derechos","esperada":"La medicalización (fines s. XIX–1945), que permanece como filtro dentro del paradigma de derechos (CDPD 2006)","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c1-t1","caso":1,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos","esperada":"No","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c1-t2","caso":1,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos","esperada":"Medicalización (fines s. XIX–1945); permanece hasta hoy como puerta de acceso","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c1-t3","caso":1,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos","esperada":"Estado de bienestar y rehabilitación (1945–1970)","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c1-t4","caso":1,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos","esperada":"Modelo social / era CDPD (1970–hoy)","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c1-l1-e1","caso":1,"seccion":"lectura","modelo":"Modelo médico","esperada":"deficiencia (individual)","aceptables":["déficit individual","defecto individual"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l1-e2","caso":1,"seccion":"lectura","modelo":"Modelo médico","esperada":"rehabilitación","aceptables":["rehabilitar","tratamiento rehabilitador"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l1-e3","caso":1,"seccion":"lectura","modelo":"Modelo médico","esperada":"certificación médica (COMPIN)","aceptables":["comisión médica","COMPIN"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l1-e4","caso":1,"seccion":"lectura","modelo":"Modelo médico","esperada":"naturalización","aceptables":["naturalización y esencialización"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l1-e5","caso":1,"seccion":"lectura","modelo":"Modelo médico","esperada":"orden productivo","aceptables":["mercado de trabajo","ritmo productivo"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l1-j1","caso":1,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c1-l1-j2","caso":1,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c1-l2-e1","caso":1,"seccion":"lectura","modelo":"Modelo social","esperada":"barreras","aceptables":["barreras sociales","obstáculos del entorno"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l2-e2","caso":1,"seccion":"lectura","modelo":"Modelo social","esperada":"cuerpo estándar","aceptables":["cuerpo normado","cuerpo «normal»"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l2-e3","caso":1,"seccion":"lectura","modelo":"Modelo social","esperada":"UPIAS","aceptables":["UPIAS 1976","Union of the Physically Impaired Against Segregation"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l2-e4","caso":1,"seccion":"lectura","modelo":"Modelo social","esperada":"antihegemónico","aceptables":["contrahegemónico"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l2-e5","caso":1,"seccion":"lectura","modelo":"Modelo social","esperada":"opresión social","aceptables":["opresión","opresión generada por el entorno"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l2-j1","caso":1,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c1-l2-j2","caso":1,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c1-l3-e1","caso":1,"seccion":"lectura","modelo":"Campana–Simmel: periodización histórica","esperada":"relación de asistencia","aceptables":["vínculo asistencial (si lo distingue del espacio 3.7.2)","relación con la asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l3-e2","caso":1,"seccion":"lectura","modelo":"Campana–Simmel: periodización histórica","esperada":"problematización","aceptables":["problematización de la discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l3-e3","caso":1,"seccion":"lectura","modelo":"Campana–Simmel: periodización histórica","esperada":"gobierno de la discapacidad","aceptables":["gobierno","gestión de la discapacidad"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l3-e4","caso":1,"seccion":"lectura","modelo":"Campana–Simmel: periodización histórica","esperada":"norma administrativa","aceptables":["definición administrativa","norma del Estado"],"tipo":"inferencial","puntos":1},{"itemId":"c1-l3-e5","caso":1,"seccion":"lectura","modelo":"Campana–Simmel: periodización histórica","esperada":"produce lo que administra","aceptables":["el Estado produce lo que administra","produce lo que luego gestiona"],"tipo":"concepto directo","puntos":1},{"itemId":"c1-l3-j1","caso":1,"seccion":"justificacion","modelo":"Campana–Simmel: periodización histórica","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c1-l3-j2","caso":1,"seccion":"justificacion","modelo":"Campana–Simmel: periodización histórica","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-f1","caso":2,"seccion":"ficha","modelo":"Diagnóstico y edad en que lo recibió","esperada":"Trastorno del espectro autista (TEA), diagnosticado a los 6 años","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c2-f2","caso":2,"seccion":"ficha","modelo":"Tiempo de espera para acceder al diagnóstico","esperada":"Dos años (de espera y viajes)","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c2-f3","caso":2,"seccion":"ficha","modelo":"Traslado que exige cada control especializado","esperada":"Dos horas por la Ruta 7 hasta Coyhaique","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c2-f4","caso":2,"seccion":"ficha","modelo":"Subsidio que recibe Rosa y condición que exige","esperada":"Subsidio Único Familiar (SUF) por carga de discapacidad; exige acreditar periódicamente la condición","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c2-f5","caso":2,"seccion":"ficha","modelo":"Momento histórico en que nace el subsidio focalizado en Chile","esperada":"1981: giro neoliberal / focalización (SUF pionero en Chile)","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-t1","caso":2,"seccion":"tabla","modelo":"Tabla de verificación: los cinco niveles del entorno","esperada":"Familia, escuela y vecindad inmediata de Benjamín","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c2-t2","caso":2,"seccion":"tabla","modelo":"Tabla de verificación: los cinco niveles del entorno","esperada":"La escuela y la familia no se articulan: reuniones en horario laboral leídas como «descompromiso»; los microsistemas coexisten sin comunicarse","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-t3","caso":2,"seccion":"tabla","modelo":"Tabla de verificación: los cinco niveles del entorno","esperada":"La Seremi decide no abrir el cupo de especialista en Coyhaique, sin consulta local; decisiones que afectan sin participación","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-t4","caso":2,"seccion":"tabla","modelo":"Tabla de verificación: los cinco niveles del entorno","esperada":"La acumulación de esperas, viajes y renuncias laborales a lo largo de la vida de Benjamín (diagnóstico tardío, egreso sin plan de transición)","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-l1-e1","caso":2,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"exosistema","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-l1-e2","caso":2,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"microsistema","aceptables":[],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l1-e3","caso":2,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"mesosistema","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-l1-e4","caso":2,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"macrosistema","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-l1-e5","caso":2,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"cronosistema","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c2-l1-j1","caso":2,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-l1-j2","caso":2,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-l2-e1","caso":2,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"exigibilidad (de los derechos)","aceptables":["derechos exigibles"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l2-e2","caso":2,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"CDPD (Convención de 2006)","aceptables":["Convención Internacional sobre los Derechos de las Personas con Discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l2-e3","caso":2,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"Ley 20.422","aceptables":["Ley 20.422 (igualdad de oportunidades e inclusión social)"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l2-e4","caso":2,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"«Nada sobre nosotros sin nosotros»","aceptables":["Nada sobre nosotros, sin nosotros"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l2-e5","caso":2,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"puerta de acceso","aceptables":["puerta de entrada","filtro de acceso"],"tipo":"inferencial","puntos":1},{"itemId":"c2-l2-j1","caso":2,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-l2-j2","caso":2,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-l3-e1","caso":2,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"Subsidio Único Familiar","aceptables":["SUF"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l3-e2","caso":2,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"hiperestatalización asistencial","aceptables":["hiperestatización asistencial"],"tipo":"inferencial","puntos":1},{"itemId":"c2-l3-e3","caso":2,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"discurso de capacidades","aceptables":["enfoque de capacidades"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l3-e4","caso":2,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"manifestaciones (no las causas)","aceptables":["manifestaciones"],"tipo":"concepto directo","puntos":1},{"itemId":"c2-l3-e5","caso":2,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"focalización condicional","aceptables":["focalización"],"tipo":"inferencial","puntos":1},{"itemId":"c2-l3-j1","caso":2,"seccion":"justificacion","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c2-l3-j2","caso":2,"seccion":"justificacion","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-f1","caso":3,"seccion":"ficha","modelo":"Localidad de nacimiento","esperada":"Tortel","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-f2","caso":3,"seccion":"ficha","modelo":"Trayectoria institucional (tres etapas)","esperada":"Escuela especial → centro ocupacional → centro especial de empleo","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-f3","caso":3,"seccion":"ficha","modelo":"Programa de filosofía aplicada en que participó","esperada":"Pensamiento Libre","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-f4","caso":3,"seccion":"ficha","modelo":"Respuesta del psicólogo del centro","esperada":"«Tú eres una usuaria; el resto de cuestiones lo llevan los profesionales»","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-f5","caso":3,"seccion":"ficha","modelo":"Lo que los indicadores clásicos de inclusión no registran en su caso","esperada":"La barrera epistémica: la forclusión de su palabra / su exclusión como agente de conocimiento","aceptables":[],"tipo":"inferencial","puntos":1},{"itemId":"c3-t1","caso":3,"seccion":"tabla","modelo":"Tabla de verificación: la trazabilidad de la institución","esperada":"No","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-t2","caso":3,"seccion":"tabla","modelo":"Tabla de verificación: la trazabilidad de la institución","esperada":"No","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-t3","caso":3,"seccion":"tabla","modelo":"Tabla de verificación: la trazabilidad de la institución","esperada":"No","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-t4","caso":3,"seccion":"tabla","modelo":"Tabla de verificación: la trazabilidad de la institución","esperada":"No","aceptables":[],"tipo":"directo","puntos":1},{"itemId":"c3-l1-e1","caso":3,"seccion":"lectura","modelo":"Forclusión","esperada":"injusticia testimonial","aceptables":["déficit de credibilidad (si nombra además el prejuicio)"],"tipo":"inferencial","puntos":1},{"itemId":"c3-l1-e2","caso":3,"seccion":"lectura","modelo":"Forclusión","esperada":"agente epistémico","aceptables":["agente de conocimiento","sujeto de conocimiento"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l1-e3","caso":3,"seccion":"lectura","modelo":"Forclusión","esperada":"elección sin deliberación","aceptables":["elección sin deliberar","elegir sin decidir"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l1-e4","caso":3,"seccion":"lectura","modelo":"Forclusión","esperada":"categorías performativas","aceptables":["categorías (performativas)","performatividad"],"tipo":"inferencial","puntos":1},{"itemId":"c3-l1-e5","caso":3,"seccion":"lectura","modelo":"Forclusión","esperada":"re-plazamiento","aceptables":["replazamiento","inclusión epistémica (si incluye la trazabilidad completa)"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l1-j1","caso":3,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-l1-j2","caso":3,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-l2-e1","caso":3,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"normalidad","aceptables":["lo normal"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l2-e2","caso":3,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"poder","aceptables":["poderes"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l2-e3","caso":3,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"imaginarios","aceptables":["imaginarios sociales"],"tipo":"inferencial","puntos":1},{"itemId":"c3-l2-e4","caso":3,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"interseccional","aceptables":["interseccionalidad"],"tipo":"inferencial","puntos":1},{"itemId":"c3-l2-e5","caso":3,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"documentos de civilización","aceptables":["documentos de civilización (Benjamin)"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l2-j1","caso":3,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-l2-j2","caso":3,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-l3-e1","caso":3,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"lógica asilar","aceptables":["lógica asilar / del encierro","tradición de asilos y talleres protegidos"],"tipo":"inferencial","puntos":1},{"itemId":"c3-l3-e2","caso":3,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"vínculo asistencial","aceptables":["relación asistencial"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l3-e3","caso":3,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"miembro subordinado","aceptables":["miembro subordinado de la comunidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l3-e4","caso":3,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"independencia con asistencia","aceptables":["vida independiente con asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l3-e5","caso":3,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"ambivalente","aceptables":["asistencia ambivalente"],"tipo":"concepto directo","puntos":1},{"itemId":"c3-l3-j1","caso":3,"seccion":"justificacion","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c3-l3-j2","caso":3,"seccion":"justificacion","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-f1","caso":4,"seccion":"ficha","modelo":"Edad","esperada":"71 años","aceptables":["71"],"tipo":"directo","puntos":1},{"itemId":"c4-f2","caso":4,"seccion":"ficha","modelo":"Causa de la pérdida visual","esperada":"Retinopatía diabética","aceptables":["retinopatía","diabetes (retinopatía diabética)","retinopatía por diabetes"],"tipo":"directo","puntos":1},{"itemId":"c4-f3","caso":4,"seccion":"ficha","modelo":"Instancia estatal que certifica su invalidez","esperada":"COMPIN","aceptables":["Comisión de Medicina Preventiva e Invalidez","la COMPIN"],"tipo":"directo","puntos":1},{"itemId":"c4-f4","caso":4,"seccion":"ficha","modelo":"Tiempo total de viaje ida y vuelta al especialista (calcular con los datos del relato)","esperada":"8 horas","aceptables":["ocho horas","8 h","(2,5 + 1,5) × 2 = 8 horas"],"tipo":"cálculo","puntos":1},{"itemId":"c4-f5","caso":4,"seccion":"ficha","modelo":"Era histórica en que nace la pensión de invalidez (no se menciona en el relato: inferir desde el marco histórico)","esperada":"Estado de bienestar (1945–1970)","aceptables":["Bienestar","era del bienestar","Estado de bienestar"],"tipo":"inferencial","puntos":1},{"itemId":"c4-t1","caso":4,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"71 años","aceptables":["71"],"tipo":"directo","puntos":1},{"itemId":"c4-t2","caso":4,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Carolina","aceptables":["Carolina Oyarzo"],"tipo":"directo","puntos":1},{"itemId":"c4-t3","caso":4,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"45 años","aceptables":["45"],"tipo":"directo","puntos":1},{"itemId":"c4-t4","caso":4,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Vecina y apoyo informal (no remunerado)","aceptables":["vecina","vecina que lo apoya","vecina, apoyo informal"],"tipo":"directo","puntos":1},{"itemId":"c4-l1-e1","caso":4,"seccion":"lectura","modelo":"Modelo médico","esperada":"deficiencia","aceptables":["déficit","alteración","patología"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l1-e2","caso":4,"seccion":"lectura","modelo":"Modelo médico","esperada":"diagnóstico","aceptables":["diagnóstico médico"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l1-e3","caso":4,"seccion":"lectura","modelo":"Modelo médico","esperada":"puerta de acceso","aceptables":["puerta","condición de acceso","requisito de acceso"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l1-e4","caso":4,"seccion":"lectura","modelo":"Modelo médico","esperada":"rehabilitación","aceptables":["reintegración funcional","normalización"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l1-e5","caso":4,"seccion":"lectura","modelo":"Modelo médico","esperada":"producción social","aceptables":["producción social de la discapacidad","origen social","dimensión social"],"tipo":"inferencial","puntos":1},{"itemId":"c4-l1-j1","caso":4,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-l1-j2","caso":4,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-l2-e1","caso":4,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"macrosistema","aceptables":["macro","nivel macrosocial"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l2-e2","caso":4,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"cronosistema","aceptables":["crono","dimensión temporal"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l2-e3","caso":4,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"mesosistema","aceptables":["meso","nivel meso"],"tipo":"inferencial","puntos":1},{"itemId":"c4-l2-e4","caso":4,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"exosistema","aceptables":["exo","nivel exo"],"tipo":"inferencial","puntos":1},{"itemId":"c4-l2-e5","caso":4,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"microsistema","aceptables":["micro","nivel micro"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l2-j1","caso":4,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-l2-j2","caso":4,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-l3-e1","caso":4,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"relación de asistencia","aceptables":["asistencia","relación asistencial","relación con la asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l3-e2","caso":4,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"vínculo asistencial","aceptables":["vínculo de asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l3-e3","caso":4,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"ambivalente","aceptables":["ambivalencia","de doble filo"],"tipo":"concepto directo","puntos":1},{"itemId":"c4-l3-e4","caso":4,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"miembro subordinado","aceptables":["miembro subalterno","beneficiario subordinado","posición subordinada"],"tipo":"inferencial","puntos":1},{"itemId":"c4-l3-e5","caso":4,"seccion":"lectura","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"condición de autonomía","aceptables":["control sobre la propia vida","instrumento de autonomía","autonomía con asistencia"],"tipo":"inferencial","puntos":1},{"itemId":"c4-l3-j1","caso":4,"seccion":"justificacion","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c4-l3-j2","caso":4,"seccion":"justificacion","modelo":"Campana–Simmel: asistencia ambivalente","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-f1","caso":5,"seccion":"ficha","modelo":"Edad","esperada":"23 años","aceptables":["23"],"tipo":"directo","puntos":1},{"itemId":"c5-f2","caso":5,"seccion":"ficha","modelo":"Primera lengua","esperada":"Lengua de señas chilena (LSCh)","aceptables":["LSCh","lengua de señas chilena","lengua de señas"],"tipo":"directo","puntos":1},{"itemId":"c5-f3","caso":5,"seccion":"ficha","modelo":"Posición de su familia respecto de la educación superior","esperada":"Primera generación universitaria de su familia","aceptables":["primera universitaria de la familia","primera generación universitaria","nadie antes estudió en la universidad"],"tipo":"directo","puntos":1},{"itemId":"c5-f4","caso":5,"seccion":"ficha","modelo":"Porcentaje de sus asignaturas con intérprete de LSCh (calcular con los datos del relato)","esperada":"50%","aceptables":["50 %","la mitad","2 de 4"],"tipo":"cálculo","puntos":1},{"itemId":"c5-f5","caso":5,"seccion":"ficha","modelo":"Instrumento internacional que funda su derecho a ajustes razonables (no se menciona en el relato: inferir desde el marco histórico)","esperada":"CDPD (2006)","aceptables":["Convención sobre los Derechos de las Personas con Discapacidad","Convención de 2006","CDPD"],"tipo":"inferencial","puntos":1},{"itemId":"c5-t1","caso":5,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"23 años","aceptables":["23"],"tipo":"directo","puntos":1},{"itemId":"c5-t2","caso":5,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Procesadora en una planta de mariscos","aceptables":["trabaja en una planta de mariscos","procesadora de mariscos","trabajadora de planta de mariscos"],"tipo":"directo","puntos":1},{"itemId":"c5-t3","caso":5,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Estudiante de enseñanza media","aceptables":["estudiante de media","escolar de enseñanza media","estudiante (liceo)"],"tipo":"directo","puntos":1},{"itemId":"c5-t4","caso":5,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Prima; compañera de arriendo en Coyhaique","aceptables":["prima","prima con quien arrienda","prima y compañera de pieza"],"tipo":"directo","puntos":1},{"itemId":"c5-l1-e1","caso":5,"seccion":"lectura","modelo":"Modelo social","esperada":"discapacidad","aceptables":["la discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l1-e2","caso":5,"seccion":"lectura","modelo":"Modelo social","esperada":"deficiencia","aceptables":["deficiencia auditiva","impairment","déficit"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l1-e3","caso":5,"seccion":"lectura","modelo":"Modelo social","esperada":"Principios Fundamentales de la Discapacidad","aceptables":["Principios Fundamentales","Fundamental Principles of Disability","documento de la UPIAS"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l1-e4","caso":5,"seccion":"lectura","modelo":"Modelo social","esperada":"comunicacionales","aceptables":["comunicativas","de comunicación","comunicacionales y actitudinales"],"tipo":"inferencial","puntos":1},{"itemId":"c5-l1-e5","caso":5,"seccion":"lectura","modelo":"Modelo social","esperada":"transformación del entorno","aceptables":["transformación social","transformación de la sociedad","cambio del entorno","remoción de barreras"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l1-j1","caso":5,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-l1-j2","caso":5,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-l2-e1","caso":5,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"dignidad","aceptables":["dignidad inherente","valor inherente"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l2-e2","caso":5,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"accesibilidad","aceptables":["accesibilidad universal"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l2-e3","caso":5,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"ajustes razonables","aceptables":["ajustes","adaptaciones razonables"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l2-e4","caso":5,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"educación inclusiva","aceptables":["educación inclusiva en todos los niveles"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l2-e5","caso":5,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"garante","aceptables":["garante de derechos","Estado garante"],"tipo":"inferencial","puntos":1},{"itemId":"c5-l2-j1","caso":5,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-l2-j2","caso":5,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-l3-e1","caso":5,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"interseccionalidad","aceptables":["intersección","cruce de opresiones"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l3-e2","caso":5,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"producción social","aceptables":["producción social de la discapacidad","construcción social"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l3-e3","caso":5,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"cuerpo-territorio","aceptables":["cuerpo territorio"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l3-e4","caso":5,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"justicia epistémica","aceptables":["justicia epistemológica"],"tipo":"concepto directo","puntos":1},{"itemId":"c5-l3-e5","caso":5,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"sujeto político","aceptables":["agente político","sujeto de derechos organizado","actor político"],"tipo":"inferencial","puntos":1},{"itemId":"c5-l3-j1","caso":5,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c5-l3-j2","caso":5,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-f1","caso":6,"seccion":"ficha","modelo":"Ley que cubrió el accidente y su año de promulgación","esperada":"Ley 16.744 (1968)","aceptables":["Ley 16.744","ley de accidentes del trabajo, 1968","Ley de Accidentes del Trabajo y Enfermedades Profesionales"],"tipo":"directo","puntos":1},{"itemId":"c6-f2","caso":6,"seccion":"ficha","modelo":"Institución que financió la rehabilitación y la prótesis","esperada":"La mutualidad","aceptables":["mutual","mutualidad del fundo","la mutualidad a la que estaba adherido el fundo"],"tipo":"directo","puntos":1},{"itemId":"c6-f3","caso":6,"seccion":"ficha","modelo":"Porcentaje de incapacidad evaluado y beneficio que correspondió","esperada":"45%; indemnización única, sin pensión","aceptables":["45% de incapacidad: solo indemnización","45 por ciento, indemnización sin pensión","45%, no alcanza pensión"],"tipo":"directo","puntos":1},{"itemId":"c6-f4","caso":6,"seccion":"ficha","modelo":"Ingreso mensual que el hogar dejó de percibir tras el accidente","esperada":"$390.000","aceptables":["390.000 pesos","$390 mil","390 mil pesos"],"tipo":"cálculo","puntos":1},{"itemId":"c6-f5","caso":6,"seccion":"ficha","modelo":"Condición que exige el programa municipal para acceder al beneficio","esperada":"Completar primero un curso de habilidades personales","aceptables":["hacer un curso de habilidades personales","completar el curso previo","aprobar el curso de habilidades"],"tipo":"directo","puntos":1},{"itemId":"c6-t1","caso":6,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos históricos","esperada":"Bienestar","aceptables":["Estado de bienestar","Estado de bienestar (1945–1970)","era del bienestar"],"tipo":"inferencial","puntos":1},{"itemId":"c6-t2","caso":6,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos históricos","esperada":"No","aceptables":["no se menciona","no"],"tipo":"inferencial","puntos":1},{"itemId":"c6-t3","caso":6,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos históricos","esperada":"Neoliberalismo","aceptables":["Neoliberalismo (1981–hoy)","gobierno neoliberal","era neoliberal"],"tipo":"inferencial","puntos":1},{"itemId":"c6-t4","caso":6,"seccion":"tabla","modelo":"Tabla de verificación: dispositivos y momentos históricos","esperada":"Caridad","aceptables":["Caridad (Edad Media – s. XVIII)","era de la caridad","marginación y caridad"],"tipo":"inferencial","puntos":1},{"itemId":"c6-l1-e1","caso":6,"seccion":"lectura","modelo":"Modelo médico","esperada":"déficit","aceptables":["deficiencia","daño","defecto"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l1-e2","caso":6,"seccion":"lectura","modelo":"Modelo médico","esperada":"prótesis","aceptables":["la prótesis","ayuda técnica"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l1-e3","caso":6,"seccion":"lectura","modelo":"Modelo médico","esperada":"porcentaje de incapacidad","aceptables":["porcentaje de invalidez","cifra de incapacidad","porcentaje"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l1-e4","caso":6,"seccion":"lectura","modelo":"Modelo médico","esperada":"normalización","aceptables":["normalidad","reintegración funcional","reinserción funcional"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l1-e5","caso":6,"seccion":"lectura","modelo":"Modelo médico","esperada":"producción social","aceptables":["producción social de la discapacidad","origen social","dimensión social"],"tipo":"inferencial","puntos":1},{"itemId":"c6-l1-j1","caso":6,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-l1-j2","caso":6,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-l2-e1","caso":6,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"vínculo asistencial","aceptables":["relación de asistencia","relación asistencial","vínculo de asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l2-e2","caso":6,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"pobre vergonzante","aceptables":["pobreza vergonzante","vergonzante"],"tipo":"inferencial","puntos":1},{"itemId":"c6-l2-e3","caso":6,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"focalización condicional","aceptables":["focalización","asistencia focalizada y condicionada","focalización de la asistencia"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l2-e4","caso":6,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"manifestaciones","aceptables":["las manifestaciones","síntomas","consecuencias"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l2-e5","caso":6,"seccion":"lectura","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"círculo máximo","aceptables":["el círculo máximo","círculo societario máximo"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l2-j1","caso":6,"seccion":"justificacion","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-l2-j2","caso":6,"seccion":"justificacion","modelo":"Campana–Simmel: gobierno neoliberal","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-l3-e1","caso":6,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"mesosistema","aceptables":["meso","nivel meso"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l3-e2","caso":6,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"macrosistema","aceptables":["macro","nivel macro"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l3-e3","caso":6,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"microsistema","aceptables":["micro","nivel micro"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l3-e4","caso":6,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"cronosistema","aceptables":["crono","nivel crono"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l3-e5","caso":6,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"exosistema","aceptables":["exo","nivel exo"],"tipo":"concepto directo","puntos":1},{"itemId":"c6-l3-j1","caso":6,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c6-l3-j2","caso":6,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-f1","caso":7,"seccion":"ficha","modelo":"Año de llegada a Chile","esperada":"2019","aceptables":["el año 2019"],"tipo":"directo","puntos":1},{"itemId":"c7-f2","caso":7,"seccion":"ficha","modelo":"Condición de salud de Valentina","esperada":"Parálisis cerebral","aceptables":["parálisis cerebral de nacimiento","PC"],"tipo":"directo","puntos":1},{"itemId":"c7-f3","caso":7,"seccion":"ficha","modelo":"Ingreso mensual aproximado de Mariela","esperada":"$270.000","aceptables":["270.000 pesos","$270 mil","270 mil pesos"],"tipo":"cálculo","puntos":1},{"itemId":"c7-f4","caso":7,"seccion":"ficha","modelo":"Rótulo que la ficha del CESFAM registra sobre Mariela","esperada":"«Madre sobreprotectora»","aceptables":["madre sobreprotectora","sobreprotectora"],"tipo":"directo","puntos":1},{"itemId":"c7-f5","caso":7,"seccion":"ficha","modelo":"Programa de la escuela en que está integrada Valentina","esperada":"Proyecto de Integración Escolar (PIE)","aceptables":["PIE","programa de integración escolar"],"tipo":"directo","puntos":1},{"itemId":"c7-t1","caso":7,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"41","aceptables":["41 años"],"tipo":"directo","puntos":1},{"itemId":"c7-t2","caso":7,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"8","aceptables":["8 años"],"tipo":"directo","puntos":1},{"itemId":"c7-t3","caso":7,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Se turna el cuidado de Valentina cuando Mariela trabaja","aceptables":["cuida a Valentina los días que Mariela trabaja","se turna el cuidado de Valentina","apoya el cuidado de Valentina"],"tipo":"directo","puntos":1},{"itemId":"c7-t4","caso":7,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Organiza la olla común de los fines de semana","aceptables":["organiza la olla común","vecina que organiza la olla común","se encarga de la olla común"],"tipo":"directo","puntos":1},{"itemId":"c7-l1-e1","caso":7,"seccion":"lectura","modelo":"Forclusión","esperada":"injusticia hermenéutica","aceptables":["injusticia hermenéutica estructural","laguna hermenéutica"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l1-e2","caso":7,"seccion":"lectura","modelo":"Forclusión","esperada":"injusticia testimonial","aceptables":["injusticia testimonial por prejuicio identitario","déficit de credibilidad testimonial"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l1-e3","caso":7,"seccion":"lectura","modelo":"Forclusión","esperada":"performativo","aceptables":["performativo de las categorías","categorías performativas","performatividad"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l1-e4","caso":7,"seccion":"lectura","modelo":"Forclusión","esperada":"agente epistémico","aceptables":["agente de conocimiento","sujeto de conocimiento","productora de conocimiento"],"tipo":"inferencial","puntos":1},{"itemId":"c7-l1-e5","caso":7,"seccion":"lectura","modelo":"Forclusión","esperada":"re-plazamiento","aceptables":["replazamiento","reemplazamiento epistémico","re-plazamiento epistémico"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l1-j1","caso":7,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-l1-j2","caso":7,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-l2-e1","caso":7,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"producción social","aceptables":["producción social de la discapacidad","construcción social","producción social de la condición"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l2-e2","caso":7,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"interseccional","aceptables":["interseccionalidad","una lectura interseccional"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l2-e3","caso":7,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"cuerpo-territorio","aceptables":["territorio-cuerpo","trayectoria cuerpo-territorio"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l2-e4","caso":7,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"poder","aceptables":["relaciones de poder","poder asimétrico"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l2-e5","caso":7,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"documentos de civilización","aceptables":["documentos de civilización (y de barbarie)","documentos de la civilización"],"tipo":"inferencial","puntos":1},{"itemId":"c7-l2-j1","caso":7,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-l2-j2","caso":7,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-l3-e1","caso":7,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"cronosistema","aceptables":["crono","nivel crono"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l3-e2","caso":7,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"microsistema","aceptables":["micro","nivel micro"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l3-e3","caso":7,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"exosistema","aceptables":["exo","nivel exo"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l3-e4","caso":7,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"macrosistema","aceptables":["macro","nivel macro"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l3-e5","caso":7,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"mesosistema","aceptables":["meso","nivel meso"],"tipo":"concepto directo","puntos":1},{"itemId":"c7-l3-j1","caso":7,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c7-l3-j2","caso":7,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-f1","caso":8,"seccion":"ficha","modelo":"Edad","esperada":"16 años","aceptables":["16"],"tipo":"directo","puntos":1},{"itemId":"c8-f2","caso":8,"seccion":"ficha","modelo":"Programa de apoyo de su escuela","esperada":"Programa de Integración Escolar (PIE)","aceptables":["PIE","Programa de Integración Escolar"],"tipo":"directo","puntos":1},{"itemId":"c8-f3","caso":8,"seccion":"ficha","modelo":"Años transcurridos desde su diagnóstico","esperada":"9 años","aceptables":["9"],"tipo":"cálculo","puntos":1},{"itemId":"c8-f4","caso":8,"seccion":"ficha","modelo":"Comuna a la que tendría que trasladarse para cursar enseñanza media","esperada":"Cochrane","aceptables":["Cochrane (internado)"],"tipo":"directo","puntos":1},{"itemId":"c8-f5","caso":8,"seccion":"ficha","modelo":"Proyecto de vida declarado","esperada":"Ser guía de turismo (navegación y senderos)","aceptables":["guía de turismo","guía de navegación y senderos","trabajar en turismo"],"tipo":"directo","puntos":1},{"itemId":"c8-t1","caso":8,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Estudiante de octavo básico con apoyo del PIE; discapacidad intelectual leve","aceptables":["estudiante con PIE","estudiante; discapacidad intelectual leve"],"tipo":"directo","puntos":1},{"itemId":"c8-t2","caso":8,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"44","aceptables":["44 años"],"tipo":"directo","puntos":1},{"itemId":"c8-t3","caso":8,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Guía de navegación lacustre","aceptables":["guía de turismo lacustre","guía de navegación","trabaja en turismo (navegación)"],"tipo":"directo","puntos":1},{"itemId":"c8-t4","caso":8,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Estudiante; sin condición de salud mencionada","aceptables":["estudiante","sin información de salud","no se menciona condición de salud"],"tipo":"inferencial","puntos":1},{"itemId":"c8-l1-e1","caso":8,"seccion":"lectura","modelo":"Modelo social","esperada":"deficiencia","aceptables":["condición","deficiencia intelectual"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l1-e2","caso":8,"seccion":"lectura","modelo":"Modelo social","esperada":"sociedad incapacita","aceptables":["la sociedad incapacita","sociedad (la que) incapacita"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l1-e3","caso":8,"seccion":"lectura","modelo":"Modelo social","esperada":"UPIAS","aceptables":["UPIAS (Union of the Physically Impaired Against Segregation)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l1-e4","caso":8,"seccion":"lectura","modelo":"Modelo social","esperada":"institucional y territorial","aceptables":["institucional","territorial","institucional-territorial"],"tipo":"inferencial","puntos":1},{"itemId":"c8-l1-e5","caso":8,"seccion":"lectura","modelo":"Modelo social","esperada":"transformación","aceptables":["transformación del entorno","modificación del entorno","transformar el entorno"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l1-j1","caso":8,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-l1-j2","caso":8,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-l2-e1","caso":8,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"sujeto de derechos","aceptables":["sujeto pleno de derechos","titular de derechos"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l2-e4","caso":8,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"CDPD","aceptables":["Convención sobre los Derechos de las Personas con Discapacidad","Convención Internacional sobre los Derechos de las Personas con Discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l2-e2","caso":8,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"inclusiva","aceptables":["inclusiva (educación inclusiva)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l2-e3","caso":8,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"ajustes razonables","aceptables":["ajustes","apoyos y ajustes razonables"],"tipo":"inferencial","puntos":1},{"itemId":"c8-l2-e5","caso":8,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"autonomía progresiva","aceptables":["autonomía (progresiva)","capacidad evolutiva"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l2-j1","caso":8,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-l2-j2","caso":8,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-l3-e1","caso":8,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"cronosistema","aceptables":["crono (nivel cronológico)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l3-e2","caso":8,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"microsistema","aceptables":["micro (nivel micro)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l3-e3","caso":8,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"macrosistema","aceptables":["macro (nivel macro)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l3-e4","caso":8,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"mesosistema","aceptables":["meso (nivel meso)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l3-e5","caso":8,"seccion":"lectura","modelo":"Modelo ecológico","esperada":"exosistema","aceptables":["exo (nivel exo)"],"tipo":"concepto directo","puntos":1},{"itemId":"c8-l3-j1","caso":8,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c8-l3-j2","caso":8,"seccion":"justificacion","modelo":"Modelo ecológico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-f1","caso":9,"seccion":"ficha","modelo":"Diagnóstico y edad en que lo recibió","esperada":"Trastorno bipolar, a los 28 años","aceptables":["trastorno bipolar a los 28","bipolaridad; 28 años"],"tipo":"directo","puntos":1},{"itemId":"c9-f2","caso":9,"seccion":"ficha","modelo":"Tratamiento farmacológico vigente","esperada":"Litio","aceptables":["tratamiento con litio"],"tipo":"directo","puntos":1},{"itemId":"c9-f3","caso":9,"seccion":"ficha","modelo":"Trabajadores que le faltan a su empleador para estar cubierto por la cuota de la Ley 21.015","esperada":"82","aceptables":["82 trabajadores"],"tipo":"cálculo","puntos":1},{"itemId":"c9-f4","caso":9,"seccion":"ficha","modelo":"Cambio de funciones que sufrió al reincorporarse","esperada":"De atención de público y caja pasó a archivar documentos en una bodega","aceptables":["la trasladaron a archivar en una bodega","de caja y público a archivo en bodega"],"tipo":"directo","puntos":1},{"itemId":"c9-f5","caso":9,"seccion":"ficha","modelo":"Palabras del estigma entre sus compañeros","esperada":"«Peligrosa» e «inconfiable»","aceptables":["peligrosa e inconfiable","peligrosa / inconfiable"],"tipo":"directo","puntos":1},{"itemId":"c9-t1","caso":9,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"34","aceptables":["34 años"],"tipo":"directo","puntos":1},{"itemId":"c9-t2","caso":9,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Pareja","aceptables":["pareja de Patricia","conviviente"],"tipo":"directo","puntos":1},{"itemId":"c9-t3","caso":9,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Mecánico","aceptables":["mecánico; sin condición de salud mencionada"],"tipo":"directo","puntos":1},{"itemId":"c9-t4","caso":9,"seccion":"tabla","modelo":"Integrantes del hogar y datos de verificación","esperada":"Estudiante; sin condición de salud mencionada","aceptables":["estudiante","no se menciona condición de salud","sin información de salud"],"tipo":"inferencial","puntos":1},{"itemId":"c9-l1-e1","caso":9,"seccion":"lectura","modelo":"Modelo médico","esperada":"patología","aceptables":["deficiencia","enfermedad","condición"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l1-e2","caso":9,"seccion":"lectura","modelo":"Modelo médico","esperada":"diagnóstico","aceptables":["diagnóstico clínico","diagnóstico psiquiátrico"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l1-e3","caso":9,"seccion":"lectura","modelo":"Modelo médico","esperada":"reintegración funcional","aceptables":["rehabilitación","reinserción funcional","reintegración"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l1-e4","caso":9,"seccion":"lectura","modelo":"Modelo médico","esperada":"normalización","aceptables":["normalidad","volver a la normalidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l1-e5","caso":9,"seccion":"lectura","modelo":"Modelo médico","esperada":"certificación","aceptables":["certificado médico","certificación médica"],"tipo":"inferencial","puntos":1},{"itemId":"c9-l1-j1","caso":9,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-l1-j2","caso":9,"seccion":"justificacion","modelo":"Modelo médico","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-l2-e1","caso":9,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"poder","aceptables":["relaciones de poder"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l2-e2","caso":9,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"interseccional","aceptables":["interseccionalidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l2-e3","caso":9,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"producción social","aceptables":["producción social de la discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l2-e4","caso":9,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"justicia epistémica","aceptables":["injusticia epistémica","credibilidad epistémica"],"tipo":"inferencial","puntos":1},{"itemId":"c9-l2-e5","caso":9,"seccion":"lectura","modelo":"Modelo crítico-interseccional","esperada":"barbarie","aceptables":["documentos de barbarie","barbarie (documentos de civilización y de barbarie)"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l2-j1","caso":9,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-l2-j2","caso":9,"seccion":"justificacion","modelo":"Modelo crítico-interseccional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-l3-e1","caso":9,"seccion":"lectura","modelo":"Campana–Simmel: focalización condicional","esperada":"relación de asistencia","aceptables":["vínculo asistencial","relación asistencial"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l3-e2","caso":9,"seccion":"lectura","modelo":"Campana–Simmel: focalización condicional","esperada":"focalización condicional","aceptables":["focalización condicionada","asistencia focalizada y condicionada"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l3-e3","caso":9,"seccion":"lectura","modelo":"Campana–Simmel: focalización condicional","esperada":"problematización","aceptables":["problematización de la discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l3-e4","caso":9,"seccion":"lectura","modelo":"Campana–Simmel: focalización condicional","esperada":"gobierno de la discapacidad","aceptables":["gobierno estatal de la discapacidad","administración estatal de la discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c9-l3-e5","caso":9,"seccion":"lectura","modelo":"Campana–Simmel: focalización condicional","esperada":"administra","aceptables":["gestiona","administra y segmenta","gestiona individualmente"],"tipo":"inferencial","puntos":1},{"itemId":"c9-l3-j1","caso":9,"seccion":"justificacion","modelo":"Campana–Simmel: focalización condicional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c9-l3-j2","caso":9,"seccion":"justificacion","modelo":"Campana–Simmel: focalización condicional","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-f1","caso":10,"seccion":"ficha","modelo":"Edad actual","esperada":"27 años","aceptables":["27"],"tipo":"directo","puntos":1},{"itemId":"c10-f2","caso":10,"seccion":"ficha","modelo":"Causa de la paraplejia y edad en que ocurrió","esperada":"Accidente en moto, a los 19 años","aceptables":["accidente de moto a los 19","lesión medular por accidente en moto; 19 años"],"tipo":"directo","puntos":1},{"itemId":"c10-f3","caso":10,"seccion":"ficha","modelo":"Años que lleva usando silla de ruedas","esperada":"8 años","aceptables":["8"],"tipo":"cálculo","puntos":1},{"itemId":"c10-f4","caso":10,"seccion":"ficha","modelo":"Organización que dirige","esperada":"Agrupación Comunal de Personas en Situación de Discapacidad de Coyhaique","aceptables":["agrupación comunal de personas en situación de discapacidad","la agrupación comunal de discapacidad de Coyhaique"],"tipo":"directo","puntos":1},{"itemId":"c10-f5","caso":10,"seccion":"ficha","modelo":"Lema del movimiento que cita","esperada":"«Nada sobre nosotros sin nosotros»","aceptables":["nada sobre nosotros sin nosotros"],"tipo":"directo","puntos":1},{"itemId":"c10-t1","caso":10,"seccion":"tabla","modelo":"Instancias de decisión y consulta a la agrupación","esperada":"No","aceptables":["no; el catastro de la agrupación fue ignorado"],"tipo":"directo","puntos":1},{"itemId":"c10-t2","caso":10,"seccion":"tabla","modelo":"Instancias de decisión y consulta a la agrupación","esperada":"Una consultora externa y los técnicos de la Dirección de Obras Municipales","aceptables":["consultora externa y técnicos municipales","a la consultora y a Obras Municipales"],"tipo":"directo","puntos":1},{"itemId":"c10-t3","caso":10,"seccion":"tabla","modelo":"Instancias de decisión y consulta a la agrupación","esperada":"No; un funcionario pidió «la opinión de los profesionales, no de los afectados»","aceptables":["no","no: pidieron la opinión de los profesionales"],"tipo":"directo","puntos":1},{"itemId":"c10-t4","caso":10,"seccion":"tabla","modelo":"Instancias de decisión y consulta a la agrupación","esperada":"La perdió porque el gimnasio municipal «no cumple los requisitos de infraestructura»","aceptables":["rechazada / perdida por la infraestructura del gimnasio","perdió la subvención por falta de accesibilidad del recinto"],"tipo":"directo","puntos":1},{"itemId":"c10-l1-e1","caso":10,"seccion":"lectura","modelo":"Modelo social","esperada":"deficiencia","aceptables":["lesión","condición del cuerpo"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l1-e2","caso":10,"seccion":"lectura","modelo":"Modelo social","esperada":"barreras","aceptables":["barreras del entorno","obstáculos del entorno"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l1-e3","caso":10,"seccion":"lectura","modelo":"Modelo social","esperada":"vida independiente","aceptables":["independencia con asistencia","vida independiente (Berkeley)"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l1-e4","caso":10,"seccion":"lectura","modelo":"Modelo social","esperada":"actitudinales","aceptables":["actitudinales (prejuicios)","de actitud"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l1-e5","caso":10,"seccion":"lectura","modelo":"Modelo social","esperada":"ajustes","aceptables":["ajustes y apoyos","ajustes razonables","modificaciones del entorno"],"tipo":"inferencial","puntos":1},{"itemId":"c10-l1-j1","caso":10,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-l1-j2","caso":10,"seccion":"justificacion","modelo":"Modelo social","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-l2-e1","caso":10,"seccion":"lectura","modelo":"Forclusión","esperada":"injusticia testimonial","aceptables":["injusticia testimonial (Fricker)","déficit de credibilidad testimonial"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l2-e4","caso":10,"seccion":"lectura","modelo":"Forclusión","esperada":"agente epistémico","aceptables":["agente de conocimiento","sujeto de conocimiento"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l2-e2","caso":10,"seccion":"lectura","modelo":"Forclusión","esperada":"monopolio de la trazabilidad","aceptables":["monopolio epistémico de la trazabilidad","monopolio de la trazabilidad epistémica"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l2-e5","caso":10,"seccion":"lectura","modelo":"Forclusión","esperada":"elección sin deliberación","aceptables":["elegir sin decidir","elección entre opciones dadas"],"tipo":"inferencial","puntos":1},{"itemId":"c10-l2-e3","caso":10,"seccion":"lectura","modelo":"Forclusión","esperada":"re-plazamiento","aceptables":["replazamiento","re-plazamiento (inclusión epistémica)"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l2-j1","caso":10,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-l2-j2","caso":10,"seccion":"justificacion","modelo":"Forclusión","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-l3-e1","caso":10,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"derechos","aceptables":["sus derechos","derechos humanos"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l3-e2","caso":10,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"CDPD","aceptables":["Convención sobre los Derechos de las Personas con Discapacidad","Convención Internacional sobre los Derechos de las Personas con Discapacidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l3-e3","caso":10,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"consulta","aceptables":["consulta y participación","participación en la toma de decisiones","ser consultados"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l3-e4","caso":10,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"accesibilidad universal","aceptables":["accesibilidad"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l3-e5","caso":10,"seccion":"lectura","modelo":"Modelo de derechos humanos","esperada":"garante","aceptables":["garante (no benefactor)","garante de derechos"],"tipo":"concepto directo","puntos":1},{"itemId":"c10-l3-j1","caso":10,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1},{"itemId":"c10-l3-j2","caso":10,"seccion":"justificacion","modelo":"Modelo de derechos humanos","esperada":"(revisión docente)","aceptables":[],"tipo":"justificación","puntos":1}]';

// ==== INICIO FUNCIONES PURAS (se extraen para el test local en Node) ====

/**
 * Normaliza texto para comparación: minúsculas, sin tildes, sin espacios
 * extremos y con espacios internos colapsados.
 */
function normalizarTexto_(s) {
  if (s === null || s === undefined) return '';
  return String(s)
    .toLowerCase()
    .trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')  // elimina tildes/diacríticos
    .replace(/\s+/g, ' ');
}

/**
 * Compara la respuesta del estudiante contra la esperada y las aceptables.
 * Devuelve: 'correcto' | 'aceptable' | 'revisar'.
 */
function compararRespuesta_(respuesta, esperada, aceptables) {
  var r = normalizarTexto_(respuesta);
  if (r === '') return 'revisar';
  if (r === normalizarTexto_(esperada)) return 'correcto';
  var lista = Array.isArray(aceptables) ? aceptables : String(aceptables || '').split('|');
  for (var i = 0; i < lista.length; i++) {
    if (r !== '' && r === normalizarTexto_(lista[i])) return 'aceptable';
  }
  return 'revisar';
}

/**
 * Interpreta un itemId según la convención:
 *   cN-fF       ficha      | cN-tT      tabla
 *   cN-lL-eE    lectura, espacio E
 *   cN-lL-jJ    justificación (revisión docente manual)
 *   cN-lL-jcJ   número de concepto justificado (auto-corregible)
 */
function parsearItemId_(itemId) {
  var m = String(itemId || '').match(/^c(\d+)-(.+)$/);
  var caso = m ? 'c' + m[1] : '';
  var resto = m ? m[2] : '';
  var seccion = 'otra';
  if (/^f\d+$/.test(resto)) seccion = 'ficha';
  else if (/^t\d+$/.test(resto)) seccion = 'tabla';
  else if (/^l\d+-(e|j|jc)\d+$/.test(resto)) seccion = 'lectura';
  return {
    caso: caso,
    seccion: seccion,
    esJustificacion: /^l\d+-j\d+$/.test(resto),
    esConceptoJustificado: /^l\d+-jc\d+$/.test(resto)
  };
}

/**
 * Escala de notas chilena con exigencia del 60%:
 * puntosAprobación (36) → notaAprobación (4,0); máximo (60) → 7,0; 0 → 1,0.
 */
function calcularNota_(puntos, puntosMax, puntosAprob, notaAprob) {
  puntos = Math.max(0, Math.min(puntosMax, Number(puntos) || 0));
  var nota;
  if (puntos <= puntosAprob) {
    nota = 1 + (notaAprob - 1) * (puntos / puntosAprob);
  } else {
    nota = notaAprob + (7 - notaAprob) * ((puntos - puntosAprob) / (puntosMax - puntosAprob));
  }
  return Math.max(1, Math.min(7, Math.round(nota * 10) / 10));
}

/** Suma puntos otorgados: total general y desglose por caso. */
function calcularTotales_(items) {
  var porCaso = {};
  var maxPorCaso = {};
  var total = 0;
  var totalMax = 0;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var c = it.caso || parsearItemId_(it.itemId).caso || 'sin-caso';
    var p = Number(it.puntosOtorgados) || 0;
    var pm = Number(it.puntosMax) || 0;
    porCaso[c] = (porCaso[c] || 0) + p;
    maxPorCaso[c] = (maxPorCaso[c] || 0) + pm;
    total += p;
    totalMax += pm;
  }
  return { total: total, totalMax: totalMax, porCaso: porCaso, maxPorCaso: maxPorCaso };
}

/** Escapa HTML para insertar texto de estudiantes en correos/panel. */
function escapeHtml_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Formatea segundos como mm:ss (o h:mm:ss si supera la hora). */
function formatearDuracion_(seg) {
  seg = Math.max(0, Math.round(Number(seg) || 0));
  var h = Math.floor(seg / 3600);
  var m = Math.floor((seg % 3600) / 60);
  var s = seg % 60;
  var mm = (m < 10 ? '0' : '') + m;
  var ss = (s < 10 ? '0' : '') + s;
  return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
}

/** Formatea número con coma decimal (estilo chileno). */
function formatoNum_(n) {
  return String(n).replace('.', ',');
}

/**
 * Construye el HTML del correo de rúbrica para un estudiante.
 * envio: {nombre, email, casos}
 * items: filas de la hoja items (objetos con las mismas claves de columna).
 * cfg:   {CURSO, ASIGNATURA, PUNTOS_TOTAL, PUNTOS_APROBACION, NOTA_APROBACION}
 */
function construirHtmlRubrica_(envio, items, cfg) {
  var totales = calcularTotales_(items);
  var nota = calcularNota_(totales.total, cfg.PUNTOS_TOTAL, cfg.PUNTOS_APROBACION, cfg.NOTA_APROBACION);

  // Agrupar ítems por caso conservando el orden de llegada.
  var ordenCasos = [];
  var porCaso = {};
  for (var i = 0; i < items.length; i++) {
    var c = items[i].caso || 'sin-caso';
    if (!porCaso[c]) { porCaso[c] = []; ordenCasos.push(c); }
    porCaso[c].push(items[i]);
  }

  var etiquetaSeccion = { lectura: 'Lectura', ficha: 'Ficha', tabla: 'Tabla', otra: 'Otros' };

  var html = '';
  html += '<div style="font-family:Arial,Helvetica,sans-serif;max-width:720px;margin:0 auto;color:#26303b;">';
  html += '<div style="background:#2f5d8a;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0;">';
  html += '<div style="font-size:18px;font-weight:bold;">' + escapeHtml_(cfg.CURSO) + '</div>';
  html += '<div style="font-size:13px;opacity:.9;">' + escapeHtml_(cfg.ASIGNATURA) + ' — Rúbrica de evaluación</div>';
  html += '</div>';
  html += '<div style="border:1px solid #d8dee6;border-top:none;padding:18px 20px;border-radius:0 0 8px 8px;">';
  html += '<p>Hola <strong>' + escapeHtml_(envio.nombre) + '</strong>:</p>';
  html += '<p>A continuación encontrarás el detalle de tu evaluación. Casos rendidos: <strong>' +
    escapeHtml_(envio.casos) + '</strong>.</p>';

  for (var k = 0; k < ordenCasos.length; k++) {
    var caso = ordenCasos[k];
    var lista = porCaso[caso];
    html += '<h3 style="margin:22px 0 8px;color:#2f5d8a;">Caso ' + escapeHtml_(caso.replace(/^c/, '')) + '</h3>';
    html += '<table style="width:100%;border-collapse:collapse;font-size:13px;">';
    html += '<tr style="background:#eef2f7;">' +
      '<th style="border:1px solid #d8dee6;padding:6px;text-align:left;">Ítem</th>' +
      '<th style="border:1px solid #d8dee6;padding:6px;text-align:left;">Tu respuesta</th>' +
      '<th style="border:1px solid #d8dee6;padding:6px;text-align:center;">Puntaje</th>' +
      '<th style="border:1px solid #d8dee6;padding:6px;text-align:left;">Comentario del docente</th></tr>';
    for (var j = 0; j < lista.length; j++) {
      var it = lista[j];
      var rotulo = it.itemId + (it.modelo ? ' — ' + it.modelo : '');
      var sec = etiquetaSeccion[it.seccion] || it.seccion || '';
      var p = Number(it.puntosOtorgados) || 0;
      var pm = Number(it.puntosMax) || 0;
      var color = p >= pm && pm > 0 ? '#1e7d32' : (p > 0 ? '#b26a00' : '#b3261e');
      html += '<tr>' +
        '<td style="border:1px solid #d8dee6;padding:6px;">' + escapeHtml_(rotulo) +
          (sec ? ' <span style="color:#6b7684;font-size:11px;">(' + escapeHtml_(sec) + ')</span>' : '') + '</td>' +
        '<td style="border:1px solid #d8dee6;padding:6px;">' + escapeHtml_(it.respuestaEstudiante || '—') + '</td>' +
        '<td style="border:1px solid #d8dee6;padding:6px;text-align:center;color:' + color + ';font-weight:bold;">' +
          formatoNum_(p) + ' / ' + formatoNum_(pm) + '</td>' +
        '<td style="border:1px solid #d8dee6;padding:6px;">' + escapeHtml_(it.comentario || '') + '</td></tr>';
    }
    var sub = totales.porCaso[caso] || 0;
    var subMax = totales.maxPorCaso[caso] || 0;
    html += '<tr style="background:#f6f8fb;font-weight:bold;">' +
      '<td colspan="2" style="border:1px solid #d8dee6;padding:6px;text-align:right;">Subtotal caso</td>' +
      '<td style="border:1px solid #d8dee6;padding:6px;text-align:center;">' + formatoNum_(sub) + ' / ' + formatoNum_(subMax) + '</td>' +
      '<td style="border:1px solid #d8dee6;padding:6px;"></td></tr>';
    html += '</table>';
  }

  html += '<div style="margin-top:22px;padding:14px 16px;background:#eef2f7;border-radius:8px;">';
  html += '<div style="font-size:15px;"><strong>Puntaje total: ' + formatoNum_(totales.total) +
    ' / ' + cfg.PUNTOS_TOTAL + ' puntos</strong></div>';
  html += '<div style="font-size:13px;margin-top:6px;">Escala de exigencia: nota 4,0 con ' +
    cfg.PUNTOS_APROBACION + ' puntos (60%).</div>';
  html += '<div style="font-size:15px;margin-top:6px;">Nota formativa equivalente: <strong>' +
    formatoNum_(nota) + '</strong></div>';
  html += '</div>';

  var mensaje = nota >= cfg.NOTA_APROBACION
    ? '¡Buen trabajo! Revisa los comentarios del docente para seguir profundizando.'
    : 'Te invitamos a revisar los comentarios del docente y reforzar los contenidos señalados.';
  html += '<p style="font-size:13px;color:#4a5568;margin-top:16px;">' + mensaje + '</p>';
  html += '<p style="font-size:12px;color:#8a94a3;">Este correo es una retroalimentación formativa generada por la plataforma de evaluación. Si tienes dudas, consulta a tu docente.</p>';
  html += '</div></div>';
  return html;
}

// ==== FIN FUNCIONES PURAS ====

// ===================== INSTALACIÓN / CONFIGURACIÓN =====================

/**
 * Crea las hojas necesarias con sus cabeceras. Ejecutar una sola vez
 * desde el editor de Apps Script (y autorizar los permisos).
 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (k) {
    var nombre = HOJAS[k];
    var claveCab = nombre; // envios|items|claves|rubricas
    var hoja = ss.getSheetByName(nombre);
    if (!hoja) hoja = ss.insertSheet(nombre);
    var cab = CABECERAS[claveCab];
    hoja.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    hoja.setFrozenRows(1);
  });
  Logger.log('setup() completado: hojas listas.');
}

/** Guarda la clave docente en las Propiedades del script. Ejecutar una vez. */
function configurarClave() {
  PropertiesService.getScriptProperties()
    .setProperty(PROP_CLAVE_DOCENTE, CLAVE_DOCENTE_INICIAL);
  Logger.log('Clave docente configurada. Recuerda cambiar CLAVE_DOCENTE_INICIAL antes de ejecutar.');
}

/**
 * Lee CLAVES_JSON y llena la hoja "claves". Ejecutar cada vez que se
 * actualice la pauta. Reemplaza las filas anteriores.
 */
function instalarClaves() {
  var datos;
  try {
    datos = JSON.parse(CLAVES_JSON);
  } catch (err) {
    throw new Error('CLAVES_JSON no es un JSON válido: ' + err);
  }
  if (!Array.isArray(datos) || datos.length === 0) {
    throw new Error('CLAVES_JSON está vacío. Pega el arreglo de claves en la constante CLAVES_JSON.');
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hoja = ss.getSheetByName(HOJAS.CLAVES);
  if (!hoja) throw new Error('No existe la hoja "claves". Ejecuta setup() primero.');

  var ultima = hoja.getLastRow();
  if (ultima > 1) {
    hoja.getRange(2, 1, ultima - 1, CABECERAS.claves.length).clearContent();
  }

  var filas = datos.map(function (c) {
    var aceptables = Array.isArray(c.aceptables) ? c.aceptables.join('|') : (c.aceptables || '');
    return [c.itemId || '', c.caso || '', c.seccion || '', c.modelo || '',
      c.esperada || '', aceptables, c.tipo || '', Number(c.puntos) || 0];
  });
  hoja.getRange(2, 1, filas.length, CABECERAS.claves.length).setValues(filas);

  // Advertencia en el registro si algún caso no suma 30 puntos.
  var sumaPorCaso = {};
  filas.forEach(function (f) { sumaPorCaso[f[1]] = (sumaPorCaso[f[1]] || 0) + f[7]; });
  Object.keys(sumaPorCaso).forEach(function (caso) {
    if (sumaPorCaso[caso] !== CONFIG.PUNTOS_POR_CASO) {
      Logger.log('ADVERTENCIA: el caso %s suma %s puntos (se esperaban %s).',
        caso, sumaPorCaso[caso], CONFIG.PUNTOS_POR_CASO);
    }
  });
  Logger.log('instalarClaves(): %s claves instaladas.', filas.length);
  return filas.length;
}

// ===================== RECEPCIÓN DE ENVÍOS (doPost) =====================

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Solicitud sin cuerpo (postData vacío).');
    }
    var datos = JSON.parse(e.postData.contents);
    var resultado = registrarEnvio_(datos);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, envioId: resultado.envioId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Guarda el envío y explota sus ítems. Usa LockService para evitar
 * escrituras concurrentes corruptas.
 */
function registrarEnvio_(datos) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var hojaEnvios = ss.getSheetByName(HOJAS.ENVIOS);
    var hojaItems = ss.getSheetByName(HOJAS.ITEMS);
    if (!hojaEnvios || !hojaItems) throw new Error('Faltan hojas. Ejecuta setup().');

    var claves = obtenerMapaClaves_(ss);

    var envioId = 'E' + new Date().getTime().toString(36) +
      Math.floor(Math.random() * 1296).toString(36);
    var ahora = new Date();
    var casosArr = Array.isArray(datos.casos) ? datos.casos : [];
    var salidas = Array.isArray(datos.salidas) ? datos.salidas : [];
    var respuestas = datos.respuestas || {};

    // ---- Explotar ítems ----
    var filasItems = [];
    var puntajeAuto = 0;
    var pendientes = 0;
    Object.keys(respuestas).forEach(function (itemId) {
      var respuesta = respuestas[itemId];
      var info = parsearItemId_(itemId);
      var clave = claves[itemId] || null;
      var esperada = clave ? clave.esperada : '';
      var aceptablesStr = clave ? clave.aceptables.join('|') : '';
      var tipo = clave ? clave.tipo : '';
      var puntosMax = clave ? clave.puntos : 0;

      var autoEstado;
      if (info.esJustificacion || !clave) {
        autoEstado = 'revisar'; // justificaciones y sin clave: revisión docente
      } else {
        autoEstado = compararRespuesta_(respuesta, esperada, clave.aceptables);
      }

      var decision = (autoEstado === 'correcto' || autoEstado === 'aceptable')
        ? 'aceptada' : 'pendiente';
      var puntos = (decision === 'aceptada') ? puntosMax : 0;
      puntajeAuto += puntos;
      if (decision === 'pendiente') pendientes++;

      filasItems.push([envioId, itemId, info.caso, info.seccion,
        clave ? clave.modelo : '', String(respuesta === null || respuesta === undefined ? '' : respuesta),
        esperada, aceptablesStr, tipo, puntosMax, autoEstado, decision, '', puntos]);
    });

    if (filasItems.length > 0) {
      hojaItems.getRange(hojaItems.getLastRow() + 1, 1, filasItems.length,
        CABECERAS.items.length).setValues(filasItems);
    }

    // ---- Fila de envío ----
    hojaEnvios.appendRow([
      envioId,
      ahora,
      datos.nombre || '',
      datos.email || '',
      casosArr.join(', '),
      datos.inicioISO || '',
      Number(datos.duracionSeg) || 0,
      salidas.length,
      JSON.stringify(salidas),
      puntajeAuto,
      puntajeAuto, // puntajeFinal parte igual al auto; se recalcula al revisar
      pendientes > 0 ? 'pendiente' : 'completa',
      'pendiente', // estadoRubrica
      JSON.stringify(datos)
    ]);

    return { envioId: envioId, puntajeAuto: puntajeAuto, pendientes: pendientes };
  } finally {
    lock.releaseLock();
  }
}

/** Lee la hoja "claves" y devuelve un mapa itemId → clave. */
function obtenerMapaClaves_(ss) {
  var hoja = ss.getSheetByName(HOJAS.CLAVES);
  var mapa = {};
  if (!hoja || hoja.getLastRow() < 2) return mapa;
  var datos = hoja.getRange(2, 1, hoja.getLastRow() - 1, CABECERAS.claves.length).getValues();
  datos.forEach(function (f) {
    if (!f[0]) return;
    mapa[String(f[0])] = {
      caso: String(f[1] || ''),
      seccion: String(f[2] || ''),
      modelo: String(f[3] || ''),
      esperada: String(f[4] || ''),
      aceptables: String(f[5] || '').split('|').map(function (s) { return s.trim(); })
        .filter(function (s) { return s !== ''; }),
      tipo: String(f[6] || ''),
      puntos: Number(f[7]) || 0
    };
  });
  return mapa;
}

// ===================== GESTIÓN DE LA PAUTA (hoja "claves") =====================

/**
 * Valida la hoja "claves" tal como está AHORA en la planilla.
 * Ejecutar manualmente después de editar o pegar claves nuevas.
 * Revisa: cantidad de ítems, puntos por caso (=30), itemIds únicos y
 * bien formados, campos obligatorios no vacíos y puntos numéricos.
 * Devuelve un informe y lo escribe en el registro (Ver → Registros).
 */
function validarPauta() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hoja = ss.getSheetByName(HOJAS.CLAVES);
  var problemas = [];
  if (!hoja || hoja.getLastRow() < 2) {
    throw new Error('La hoja "claves" está vacía. Ejecuta instalarClaves() o pega la pauta.');
  }
  var datos = hoja.getRange(2, 1, hoja.getLastRow() - 1, CABECERAS.claves.length).getValues();

  var vistos = {};
  var sumaPorCaso = {};
  var itemsPorCaso = {};
  var filasVacias = 0;

  datos.forEach(function (f, i) {
    var fila = i + 2;
    var itemId = String(f[0] || '').trim();
    if (!itemId) { filasVacias++; return; } // fila totalmente en blanco al final

    // Formato del itemId
    var info = parsearItemId_(itemId);
    if (!info.caso || info.seccion === 'otra') {
      problemas.push('Fila ' + fila + ': itemId con formato irreconocible («' + itemId + '»).');
    }
    // Duplicados
    if (vistos[itemId]) {
      problemas.push('Fila ' + fila + ': itemId duplicado «' + itemId + '» (también en fila ' + vistos[itemId] + ').');
    } else {
      vistos[itemId] = fila;
    }
    // Campos obligatorios
    if (!String(f[4] || '').trim()) {
      problemas.push('Fila ' + fila + ' («' + itemId + '»): «esperada» vacía.');
    }
    var puntos = Number(f[7]);
    if (isNaN(puntos) || puntos < 0) {
      problemas.push('Fila ' + fila + ' («' + itemId + '»): puntos no numéricos o negativos («' + f[7] + '»).');
      puntos = 0;
    }
    var caso = String(f[1] || info.caso.replace(/^c/, '') || '?');
    sumaPorCaso[caso] = (sumaPorCaso[caso] || 0) + puntos;
    itemsPorCaso[caso] = (itemsPorCaso[caso] || 0) + 1;
  });

  // Puntos por caso
  Object.keys(sumaPorCaso).forEach(function (caso) {
    if (sumaPorCaso[caso] !== CONFIG.PUNTOS_POR_CASO) {
      problemas.push('Caso ' + caso + ': suma ' + sumaPorCaso[caso] +
        ' puntos (se esperaban ' + CONFIG.PUNTOS_POR_CASO + ').');
    }
  });

  var informe = {
    ok: problemas.length === 0,
    totalItems: Object.keys(vistos).length,
    filasVaciasIgnoradas: filasVacias,
    casosEncontrados: Object.keys(sumaPorCaso).length,
    puntosPorCaso: sumaPorCaso,
    itemsPorCaso: itemsPorCaso,
    problemas: problemas
  };
  Logger.log(JSON.stringify(informe, null, 2));
  return informe;
}

/**
 * Reinstala la hoja "claves" leyendo otra hoja de la MISMA planilla
 * (por defecto una hoja llamada "claves_nuevas"). Uso típico: pegaste la
 * pauta editada desde el Libro de claves (Excel) en una hoja auxiliar y
 * quieres promoverla a oficial. Valida antes de reemplazar; si la nueva
 * pauta no pasa la validación, NO toca la hoja oficial.
 *
 * @param {string=} nombreHojaOrigen  Nombre de la hoja auxiliar (def: "claves_nuevas").
 * @return {object} informe de validación + cuántas claves quedaron instaladas.
 */
function instalarClavesDesdeHoja(nombreHojaOrigen) {
  var origen = nombreHojaOrigen || 'claves_nuevas';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaOrigen = ss.getSheetByName(origen);
  if (!hojaOrigen || hojaOrigen.getLastRow() < 2) {
    throw new Error('No existe la hoja «' + origen + '» o está vacía. ' +
      'Pega ahí la pauta nueva (mismas columnas que «claves») y reintenta.');
  }
  var hojaClaves = ss.getSheetByName(HOJAS.CLAVES);
  if (!hojaClaves) throw new Error('No existe la hoja «claves». Ejecuta setup() primero.');

  var datos = hojaOrigen.getRange(2, 1, hojaOrigen.getLastRow() - 1, CABECERAS.claves.length)
    .getValues()
    .filter(function (f) { return String(f[0] || '').trim() !== ''; });

  if (datos.length === 0) throw new Error('La hoja «' + origen + '» no tiene claves válidas.');

  // Validación previa (misma lógica que validarPauta pero sobre los datos nuevos)
  var vistos = {};
  var sumaPorCaso = {};
  var problemas = [];
  datos.forEach(function (f, i) {
    var itemId = String(f[0]).trim();
    if (vistos[itemId]) problemas.push('itemId duplicado: ' + itemId);
    vistos[itemId] = true;
    if (!String(f[4] || '').trim()) problemas.push(itemId + ': «esperada» vacía');
    var puntos = Number(f[7]) || 0;
    var caso = String(f[1] || '?');
    sumaPorCaso[caso] = (sumaPorCaso[caso] || 0) + puntos;
  });
  Object.keys(sumaPorCaso).forEach(function (caso) {
    if (sumaPorCaso[caso] !== CONFIG.PUNTOS_POR_CASO) {
      problemas.push('Caso ' + caso + ' suma ' + sumaPorCaso[caso] +
        ' (esperados ' + CONFIG.PUNTOS_POR_CASO + ')');
    }
  });
  if (problemas.length > 0) {
    Logger.log('VALIDACIÓN FALLIDA:\n' + problemas.join('\n'));
    throw new Error('La pauta nueva tiene ' + problemas.length +
      ' problema(s); no se instaló nada. Revisa el registro (Ver → Registros).');
  }

  // Reemplazo con lock para no cruzarse con un envío en curso
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ultima = hojaClaves.getLastRow();
    if (ultima > 1) {
      hojaClaves.getRange(2, 1, ultima - 1, CABECERAS.claves.length).clearContent();
    }
    hojaClaves.getRange(2, 1, datos.length, CABECERAS.claves.length).setValues(datos);
  } finally {
    lock.releaseLock();
  }
  Logger.log('instalarClavesDesdeHoja(): %s claves instaladas desde «%s».', datos.length, origen);
  return { ok: true, instaladas: datos.length, origen: origen };
}

/**
 * Agrega una variante aceptable a una clave existente (columna «aceptables»).
 * Se llama desde el panel docente cuando aceptas una respuesta que el
 * sistema había marcado «revisar» y quieres que futuras respuestas
 * idénticas se auto-corrijan. No duplica variantes ya registradas
 * (comparación normalizada) ni permite variantes iguales a «esperada».
 *
 * @param {string} clave    Clave docente.
 * @param {string} itemId   Ítem al que agregar la variante (p. ej. "c3-l1-e2").
 * @param {string} variante Texto de la respuesta aceptada.
 * @return {object} { ok, itemId, aceptables (lista final), agregada (bool) }
 */
function agregarAceptable(clave, itemId, variante) {
  exigirClave_(clave);
  variante = String(variante || '').trim();
  if (!variante) throw new Error('La variante está vacía.');
  if (variante.indexOf('|') !== -1) {
    throw new Error('La variante no puede contener el carácter «|» (separa variantes).');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var hoja = ss.getSheetByName(HOJAS.CLAVES);
    if (!hoja || hoja.getLastRow() < 2) throw new Error('Hoja «claves» vacía.');

    var datos = hoja.getRange(2, 1, hoja.getLastRow() - 1, CABECERAS.claves.length).getValues();
    for (var i = 0; i < datos.length; i++) {
      if (String(datos[i][0]) !== String(itemId)) continue;

      var esperada = String(datos[i][4] || '');
      var lista = String(datos[i][5] || '').split('|')
        .map(function (s) { return s.trim(); })
        .filter(function (s) { return s !== ''; });

      // ¿Ya cubierta por esperada o por una variante existente?
      var yaEsta = compararRespuesta_(variante, esperada, lista);
      if (yaEsta === 'correcto' || yaEsta === 'aceptable') {
        return { ok: true, itemId: itemId, aceptables: lista, agregada: false,
          nota: 'La variante ya era aceptada por la pauta vigente.' };
      }

      lista.push(variante);
      hoja.getRange(i + 2, 6).setValue(lista.join('|'));
      return { ok: true, itemId: itemId, aceptables: lista, agregada: true };
    }
    throw new Error('No se encontró el itemId «' + itemId + '» en la hoja claves.');
  } finally {
    lock.releaseLock();
  }
}

// ===================== PANEL DOCENTE (doGet) =====================

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.panel === '1') {
    if (!validarClave_(p.clave)) {
      return ContentService
        .createTextOutput('403 — Acceso denegado. Clave docente incorrecta o no configurada.')
        .setMimeType(ContentService.MimeType.TEXT);
    }
    var plantilla = HtmlService.createTemplateFromFile('dashboard');
    plantilla.claveInyectada = p.clave;
    return plantilla.evaluate()
      .setTitle('Panel docente — Evaluación')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return ContentService
    .createTextOutput('Backend de evaluación activo.')
    .setMimeType(ContentService.MimeType.TEXT);
}

function validarClave_(clave) {
  var guardada = PropertiesService.getScriptProperties().getProperty(PROP_CLAVE_DOCENTE);
  return !!guardada && clave === guardada;
}

function exigirClave_(clave) {
  if (!validarClave_(clave)) throw new Error('Acceso denegado (clave inválida).');
}

// ===================== FUNCIONES DEL DASHBOARD (google.script.run) =====================

/** Lista los envíos con conteo de ítems pendientes de revisión. */
function listarEnvios(clave) {
  exigirClave_(clave);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaE = ss.getSheetByName(HOJAS.ENVIOS);
  if (!hojaE || hojaE.getLastRow() < 2) return [];

  // Conteo de pendientes por envío en una sola lectura.
  var pendientesPorEnvio = {};
  var hojaI = ss.getSheetByName(HOJAS.ITEMS);
  if (hojaI && hojaI.getLastRow() > 1) {
    var datosI = hojaI.getRange(2, 1, hojaI.getLastRow() - 1, CABECERAS.items.length).getValues();
    var colDecision = CABECERAS.items.indexOf('decision');
    datosI.forEach(function (f) {
      if (f[colDecision] === 'pendiente') {
        pendientesPorEnvio[f[0]] = (pendientesPorEnvio[f[0]] || 0) + 1;
      }
    });
  }

  var datosE = hojaE.getRange(2, 1, hojaE.getLastRow() - 1, CABECERAS.envios.length).getValues();
  var col = {};
  CABECERAS.envios.forEach(function (c, i) { col[c] = i; });
  return datosE.map(function (f) {
    return {
      envioId: f[col.envioId],
      fecha: f[col.timestampRecepcion] instanceof Date
        ? f[col.timestampRecepcion].toISOString() : String(f[col.timestampRecepcion]),
      nombre: f[col.nombre],
      email: f[col.email],
      casos: f[col.casos],
      duracionSeg: Number(f[col.duracionSeg]) || 0,
      numSalidas: Number(f[col.numSalidas]) || 0,
      puntajeAuto: Number(f[col.puntajeAuto]) || 0,
      puntajeFinal: Number(f[col.puntajeFinal]) || 0,
      pendientes: pendientesPorEnvio[f[col.envioId]] || 0,
      estadoRevision: f[col.estadoRevision],
      estadoRubrica: f[col.estadoRubrica]
    };
  }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
}

/** Detalle completo de un envío: datos, integridad e ítems. */
function detalleEnvio(clave, envioId) {
  exigirClave_(clave);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaE = ss.getSheetByName(HOJAS.ENVIOS);
  var datosE = hojaE.getRange(2, 1, hojaE.getLastRow() - 1, CABECERAS.envios.length).getValues();
  var colE = {};
  CABECERAS.envios.forEach(function (c, i) { colE[c] = i; });
  var envio = null;
  for (var i = 0; i < datosE.length; i++) {
    if (datosE[i][colE.envioId] === envioId) {
      var f = datosE[i];
      var salidas = [];
      try { salidas = JSON.parse(f[colE.detalleSalidas] || '[]'); } catch (err) { salidas = []; }
      envio = {
        envioId: f[colE.envioId],
        fecha: f[colE.timestampRecepcion] instanceof Date
          ? f[colE.timestampRecepcion].toISOString() : String(f[colE.timestampRecepcion]),
        nombre: f[colE.nombre],
        email: f[colE.email],
        casos: f[colE.casos],
        inicioISO: f[colE.inicioISO],
        duracionSeg: Number(f[colE.duracionSeg]) || 0,
        numSalidas: Number(f[colE.numSalidas]) || 0,
        salidas: salidas,
        puntajeAuto: Number(f[colE.puntajeAuto]) || 0,
        puntajeFinal: Number(f[colE.puntajeFinal]) || 0,
        estadoRevision: f[colE.estadoRevision],
        estadoRubrica: f[colE.estadoRubrica]
      };
      break;
    }
  }
  if (!envio) throw new Error('Envío no encontrado: ' + envioId);

  var hojaI = ss.getSheetByName(HOJAS.ITEMS);
  var items = [];
  if (hojaI && hojaI.getLastRow() > 1) {
    var datosI = hojaI.getRange(2, 1, hojaI.getLastRow() - 1, CABECERAS.items.length).getValues();
    datosI.forEach(function (fi, idx) {
      if (fi[0] !== envioId) return;
      items.push({
        fila: idx + 2, // número de fila real en la hoja (para guardarDecision)
        envioId: fi[0], itemId: fi[1], caso: fi[2], seccion: fi[3], modelo: fi[4],
        respuestaEstudiante: fi[5], esperada: fi[6], aceptables: fi[7],
        tipo: fi[8], puntosMax: Number(fi[9]) || 0,
        autoEstado: fi[10], decision: fi[11], comentario: fi[12],
        puntosOtorgados: Number(fi[13]) || 0
      });
    });
  }
  return { envio: envio, items: items };
}

/**
 * Guarda la decisión docente sobre un ítem y recalcula el envío.
 * decision: 'aceptada' | 'rechazada' | 'pendiente'.
 */
function guardarDecision(clave, fila, decision, comentario, puntos) {
  exigirClave_(clave);
  if (['aceptada', 'rechazada', 'pendiente'].indexOf(decision) === -1) {
    throw new Error('Decisión inválida: ' + decision);
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var hojaI = ss.getSheetByName(HOJAS.ITEMS);
    var colPuntosMax = CABECERAS.items.indexOf('puntosMax') + 1;
    var colDecision = CABECERAS.items.indexOf('decision') + 1;
    var colComentario = CABECERAS.items.indexOf('comentario') + 1;
    var colPuntos = CABECERAS.items.indexOf('puntosOtorgados') + 1;

    var puntosMax = Number(hojaI.getRange(fila, colPuntosMax).getValue()) || 0;
    var p = Number(puntos);
    if (isNaN(p) || p < 0) p = 0;
    if (p > puntosMax) p = puntosMax;
    if (decision === 'rechazada' && (puntos === null || puntos === undefined || puntos === '')) p = 0;
    if (decision === 'aceptada' && (puntos === null || puntos === undefined || puntos === '')) p = puntosMax;
    if (decision === 'pendiente') p = 0;

    var envioId = hojaI.getRange(fila, 1).getValue();
    hojaI.getRange(fila, colDecision).setValue(decision);
    hojaI.getRange(fila, colComentario).setValue(comentario || '');
    hojaI.getRange(fila, colPuntos).setValue(p);

    var resumen = recalcularEnvio_(ss, envioId);
    return { ok: true, envioId: envioId, puntajeFinal: resumen.puntajeFinal,
      pendientes: resumen.pendientes, estadoRevision: resumen.estadoRevision };
  } finally {
    lock.releaseLock();
  }
}

/** Recalcula puntajeFinal y estadoRevision de un envío. */
function recalcularEnvio_(ss, envioId) {
  var hojaI = ss.getSheetByName(HOJAS.ITEMS);
  var datosI = hojaI.getRange(2, 1, hojaI.getLastRow() - 1, CABECERAS.items.length).getValues();
  var colDecision = CABECERAS.items.indexOf('decision');
  var colPuntos = CABECERAS.items.indexOf('puntosOtorgados');
  var total = 0, pendientes = 0;
  datosI.forEach(function (f) {
    if (f[0] !== envioId) return;
    total += Number(f[colPuntos]) || 0;
    if (f[colDecision] === 'pendiente') pendientes++;
  });
  var estado = pendientes > 0 ? 'pendiente' : 'completa';

  var hojaE = ss.getSheetByName(HOJAS.ENVIOS);
  var datosE = hojaE.getRange(2, 1, hojaE.getLastRow() - 1, CABECERAS.envios.length).getValues();
  var colId = CABECERAS.envios.indexOf('envioId');
  var colPF = CABECERAS.envios.indexOf('puntajeFinal') + 1;
  var colER = CABECERAS.envios.indexOf('estadoRevision') + 1;
  for (var i = 0; i < datosE.length; i++) {
    if (datosE[i][colId] === envioId) {
      hojaE.getRange(i + 2, colPF).setValue(total);
      hojaE.getRange(i + 2, colER).setValue(estado);
      break;
    }
  }
  return { puntajeFinal: total, pendientes: pendientes, estadoRevision: estado };
}

// ===================== REPORTE GENERAL =====================

function reporteGeneral(clave) {
  exigirClave_(clave);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var envios = listarEnvios(clave);

  // Ítems de todos los envíos
  var hojaI = ss.getSheetByName(HOJAS.ITEMS);
  var items = [];
  if (hojaI && hojaI.getLastRow() > 1) {
    var datosI = hojaI.getRange(2, 1, hojaI.getLastRow() - 1, CABECERAS.items.length).getValues();
    datosI.forEach(function (f) {
      items.push({ envioId: f[0], itemId: f[1], caso: f[2], seccion: f[3], modelo: f[4],
        respuestaEstudiante: f[5], autoEstado: f[10], decision: f[11],
        puntosMax: Number(f[9]) || 0, puntosOtorgados: Number(f[13]) || 0 });
    });
  }

  // Puntaje por caso por envío → promedio por caso
  var porCasoEnvio = {};
  items.forEach(function (it) {
    var k = it.envioId + '|' + it.caso;
    porCasoEnvio[k] = (porCasoEnvio[k] || 0) + it.puntosOtorgados;
  });
  var sumaPorCaso = {}, nPorCaso = {};
  Object.keys(porCasoEnvio).forEach(function (k) {
    var caso = k.split('|')[1];
    sumaPorCaso[caso] = (sumaPorCaso[caso] || 0) + porCasoEnvio[k];
    nPorCaso[caso] = (nPorCaso[caso] || 0) + 1;
  });
  var promedioPorCaso = Object.keys(sumaPorCaso).sort().map(function (c) {
    return { caso: c, promedio: Math.round((sumaPorCaso[c] / nPorCaso[c]) * 10) / 10,
      n: nPorCaso[c] };
  });

  // Ítems con más errores (puntos otorgados < máximo) y distractores frecuentes
  var erroresPorItem = {}, totalPorItem = {};
  var distractores = {};
  items.forEach(function (it) {
    var info = parsearItemId_(it.itemId);
    totalPorItem[it.itemId] = (totalPorItem[it.itemId] || 0) + 1;
    if (it.puntosOtorgados < it.puntosMax) {
      erroresPorItem[it.itemId] = (erroresPorItem[it.itemId] || 0) + 1;
    }
    // Distractor: respuesta cerrada sin puntaje (no aplica a justificaciones)
    if (!info.esJustificacion && it.puntosOtorgados === 0 &&
        normalizarTexto_(it.respuestaEstudiante) !== '') {
      var kd = it.itemId + '|' + normalizarTexto_(it.respuestaEstudiante);
      if (!distractores[kd]) {
        distractores[kd] = { itemId: it.itemId, respuesta: String(it.respuestaEstudiante), veces: 0 };
      }
      distractores[kd].veces++;
    }
  });
  var itemsConMasErrores = Object.keys(erroresPorItem).map(function (id) {
    return { itemId: id, errores: erroresPorItem[id], total: totalPorItem[id] || 0 };
  }).sort(function (a, b) { return b.errores - a.errores; }).slice(0, 15);
  var distractoresTop = Object.keys(distractores).map(function (k) { return distractores[k]; })
    .filter(function (d) { return d.veces >= 2; })
    .sort(function (a, b) { return b.veces - a.veces; }).slice(0, 20);

  // Duración promedio y rango
  var duraciones = envios.map(function (e) { return e.duracionSeg; })
    .filter(function (d) { return d > 0; });
  var duracion = { promedioSeg: 0, minSeg: 0, maxSeg: 0 };
  if (duraciones.length > 0) {
    duracion.promedioSeg = Math.round(duraciones.reduce(function (a, b) { return a + b; }, 0) / duraciones.length);
    duracion.minSeg = Math.min.apply(null, duraciones);
    duracion.maxSeg = Math.max.apply(null, duraciones);
  }

  // Distribución de casos elegidos
  var distribucion = {};
  envios.forEach(function (e) {
    String(e.casos || '').split(',').forEach(function (c) {
      c = c.trim();
      if (c) distribucion['c' + c.replace(/^c/, '')] = (distribucion['c' + c.replace(/^c/, '')] || 0) + 1;
    });
  });

  return {
    totalEnvios: envios.length,
    porEstudiante: envios.map(function (e) {
      return { nombre: e.nombre, email: e.email, casos: e.casos,
        puntaje: e.puntajeFinal, duracionSeg: e.duracionSeg,
        salidas: e.numSalidas,
        nota: calcularNota_(e.puntajeFinal, CONFIG.PUNTOS_TOTAL,
          CONFIG.PUNTOS_APROBACION, CONFIG.NOTA_APROBACION) };
    }),
    promedioPorCaso: promedioPorCaso,
    itemsConMasErrores: itemsConMasErrores,
    distractores: distractoresTop,
    duracion: duracion,
    distribucionCasos: distribucion
  };
}

// ===================== RÚBRICAS POR CORREO =====================

/** Envía la rúbrica de un envío específico. */
function enviarRubrica(clave, envioId) {
  exigirClave_(clave);
  return enviarRubricaInterno_(envioId);
}

function enviarRubricaInterno_(envioId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaE = ss.getSheetByName(HOJAS.ENVIOS);
  var datosE = hojaE.getRange(2, 1, hojaE.getLastRow() - 1, CABECERAS.envios.length).getValues();
  var colE = {};
  CABECERAS.envios.forEach(function (c, i) { colE[c] = i; });
  var envio = null, filaEnvio = -1;
  for (var i = 0; i < datosE.length; i++) {
    if (datosE[i][colE.envioId] === envioId) { envio = datosE[i]; filaEnvio = i + 2; break; }
  }
  if (!envio) throw new Error('Envío no encontrado: ' + envioId);
  var email = String(envio[colE.email] || '').trim();
  if (!email) throw new Error('El envío ' + envioId + ' no tiene correo de destino.');

  var hojaI = ss.getSheetByName(HOJAS.ITEMS);
  var datosI = hojaI.getRange(2, 1, hojaI.getLastRow() - 1, CABECERAS.items.length).getValues();
  var items = [];
  datosI.forEach(function (f) {
    if (f[0] !== envioId) return;
    items.push({ itemId: f[1], caso: f[2], seccion: f[3], modelo: f[4],
      respuestaEstudiante: f[5], puntosMax: Number(f[9]) || 0,
      comentario: f[12], puntosOtorgados: Number(f[13]) || 0 });
  });
  if (items.length === 0) throw new Error('El envío ' + envioId + ' no tiene ítems.');

  var totales = calcularTotales_(items);
  var nota = calcularNota_(totales.total, CONFIG.PUNTOS_TOTAL,
    CONFIG.PUNTOS_APROBACION, CONFIG.NOTA_APROBACION);
  var html = construirHtmlRubrica_(
    { nombre: envio[colE.nombre], email: email, casos: envio[colE.casos] },
    items, CONFIG);

  var asunto = 'Rúbrica de evaluación — ' + CONFIG.CURSO;
  var textoPlano = 'Hola ' + envio[colE.nombre] + ': tu puntaje total fue ' +
    totales.total + ' / ' + CONFIG.PUNTOS_TOTAL + ' (nota formativa ' +
    formatoNum_(nota) + '). Revisa el detalle en la versión HTML de este correo.';
  MailApp.sendEmail({ to: email, subject: asunto, body: textoPlano, htmlBody: html });

  // Registrar en hoja "rubricas" y marcar el envío
  var hojaR = ss.getSheetByName(HOJAS.RUBRICAS);
  hojaR.appendRow([envioId, new Date(), email, totales.total, nota]);
  var colERu = CABECERAS.envios.indexOf('estadoRubrica') + 1;
  hojaE.getRange(filaEnvio, colERu).setValue('enviada');
  return { ok: true, envioId: envioId, destinatario: email, puntaje: totales.total, nota: nota };
}

/**
 * Envía las rúbricas pendientes (estadoRubrica != 'enviada') cuya revisión
 * esté completa. Pausa entre correos para respetar la cuota de MailApp.
 */
function enviarRubricasPendientes(clave) {
  exigirClave_(clave);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hojaE = ss.getSheetByName(HOJAS.ENVIOS);
  if (!hojaE || hojaE.getLastRow() < 2) return { enviadas: 0, omitidas: 0, errores: [] };
  var datosE = hojaE.getRange(2, 1, hojaE.getLastRow() - 1, CABECERAS.envios.length).getValues();
  var colE = {};
  CABECERAS.envios.forEach(function (c, i) { colE[c] = i; });

  var enviadas = 0, omitidas = 0, errores = [];
  datosE.forEach(function (f) {
    if (f[colE.estadoRubrica] === 'enviada') return;
    if (f[colE.estadoRevision] !== 'completa') { omitidas++; return; }
    try {
      enviarRubricaInterno_(f[colE.envioId]);
      enviadas++;
      Utilities.sleep(CONFIG.PAUSA_CORREOS_MS);
    } catch (err) {
      errores.push(f[colE.envioId] + ': ' + err);
    }
  });
  return { enviadas: enviadas, omitidas: omitidas, errores: errores };
}
