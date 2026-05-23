const socket = io();
let localStream;
let peerConnection = null;
let miRol = null;
let miNombre = '';
let salaId = null;
let llamadaEnCurso = false;
let ofertaPendiente = null;

// Variables para controles
let audioEnabled = true;
let videoEnabled = true;
let screenStream = null;
let pcPantalla = null;
let compartiendo = false;
let currentCall = null;

// Elementos DOM
const registroContainer = document.getElementById('registroContainer');
const appContent = document.getElementById('appContent');
const estadoConexion = document.getElementById('estadoConexion');
const miNombreSpan = document.getElementById('miNombre');
const localNombre = document.getElementById('localNombre');
const videoSection = document.getElementById('videoSection');
const llamadaEntrante = document.getElementById('llamadaEntrante');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const colgarBtn = document.getElementById('colgarBtn');
const doctorSection = document.getElementById('doctorSection');
const pacienteSection = document.getElementById('pacienteSection');
const pacientesContainer = document.getElementById('pacientesContainer');
const doctorInfo = document.getElementById('doctorInfo');
const rolTexto = document.getElementById('rolTexto');

// Botones de control
const muteAudioBtn = document.getElementById('muteAudioBtn');
const muteVideoBtn = document.getElementById('muteVideoBtn');
const compartirBtn = document.getElementById('compartirBtn');
const manoBtn = document.getElementById('manoBtn');

// ============================================
// DIAGNÓSTICO - Ver TODOS los eventos
// ============================================
socket.onAny((event, ...args) => {
    console.log(`📡 EVENTO RECIBIDO: ${event}`, args);
});

// Verificar cuando el doctor inicia compartir
const originalCompartir = compartirBtn.addEventListener('click', async () => {
    console.log('🖱️ Click en compartir');
    // ... resto del código
});

// ============================================
// CONEXIÓN
// ============================================
socket.on('connect', () => {
    document.querySelector('.punto').classList.add('conectado');
    document.querySelector('#estadoConexion span:last-child').textContent = 'Conectado';
});

// ============================================
// REGISTRO
// ============================================
document.getElementById('registrarBtn').addEventListener('click', registrar);

function registrar() {
    const nombre = document.getElementById('nombreInput').value.trim();
    const rol = document.querySelector('input[name="rol"]:checked').value;
    
    if (!nombre) return alert('Ingresa tu nombre');

    miNombre = nombre;
    miRol = rol;
    miNombreSpan.textContent = nombre;
    localNombre.textContent = nombre;
    
    registroContainer.style.display = 'none';
    appContent.style.display = 'block';
    
    if (rol === 'doctor') {
        rolTexto.textContent = 'Eres el doctor';
        socket.emit('doctor-registrar', { nombre });
    } else {
        rolTexto.textContent = 'Eres paciente';
        pacienteSection.style.display = 'block';
        doctorInfo.innerHTML = `
            <div style="padding:20px; text-align:center;">
                <input type="text" id="codigoInput" placeholder="Código de sala" style="padding:10px; width:200px; border-radius:5px; border:1px solid #ccc;">
                <button onclick="unirseSala()" style="padding:10px 20px; margin:10px; background:#0078d7; color:white; border:none; border-radius:5px; cursor:pointer;">Unirse</button>
            </div>
        `;
    }
    // Después de definir el rol, ocultar botones según corresponda
if (miRol === 'paciente') {
    document.getElementById('compartirBtn').style.display = 'none';
} else {
    document.getElementById('compartirBtn').style.display = 'inline-flex';
}
    
    // Iniciar cámara
    navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        .then(stream => {
            localStream = stream;
            localVideo.srcObject = stream;
            localVideo.muted = true;
            videoSection.style.display = 'block';
        })
        .catch(console.error);
}

// Función para paciente unirse
window.unirseSala = function() {
    const codigo = document.getElementById('codigoInput').value;
    if (codigo) {
        salaId = codigo;
        socket.emit('paciente-unirse', { nombre: miNombre, salaId });
    }
};

// ============================================
// RESPUESTAS DEL SERVIDOR
// ============================================
socket.on('consulta-creada', ({ salaId: nuevaSala }) => {
    salaId = nuevaSala;
    doctorSection.style.display = 'block';
    document.getElementById('salaLink').textContent = salaId;
    document.getElementById('salaLink').style.fontSize = '24px';
});

socket.on('paciente-conectado', ({ paciente }) => {
    const card = document.createElement('div');
    card.className = 'paciente-card';
    card.innerHTML = `<div style="padding:10px;">${paciente.nombre}</div>`;
    card.onclick = () => iniciarLlamada(paciente.id, paciente.nombre);
    pacientesContainer.appendChild(card);
});

socket.on('unido-a-consulta', ({ doctor }) => {
    doctorInfo.innerHTML = `<div style="padding:20px; text-align:center; background:#e8f4f8; border-radius:10px;">Conectado con Dr. ${doctor.nombre}</div>`;
});

// ============================================
// WEBRTC - VIDELLAMADA
// ============================================
async function iniciarLlamada(pacienteId, pacienteNombre) {
    console.log('Iniciando llamada...');
    
    currentCall = { targetId: pacienteId, targetNombre: pacienteNombre };
    
    peerConnection = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    
    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    
    peerConnection.ontrack = (event) => {
        console.log('✅ Recibido stream remoto');
        remoteVideo.srcObject = event.streams[0];
        
        document.getElementById('remoteLabel').textContent = `Con ${pacienteNombre}`;
        document.getElementById('llamadaOverlay').style.display = 'none';
        
        remoteVideo.onloadeddata = () => {
            remoteVideo.play()
                .then(() => {
                    console.log('✅ Video reproduciendo');
                    llamadaEnCurso = true;
                })
                .catch(e => console.log('Error play:', e));
        };
    };
    
    peerConnection.onicecandidate = (e) => {
        if (e.candidate) {
            socket.emit('candidato', { targetId: pacienteId, candidato: e.candidate });
        }
    };
    
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    socket.emit('oferta', { targetId: pacienteId, oferta: offer, callerName: miNombre });
    
    colgarBtn.disabled = false;
}

// PACIENTE: Recibir oferta
socket.on('oferta', async (data) => {
    if (miRol !== 'paciente') return;
    
    ofertaPendiente = data;
    document.getElementById('llamadaDe').textContent = data.callerName;
    llamadaEntrante.style.display = 'block';
});

// PACIENTE: Aceptar llamada
document.getElementById('aceptarLlamadaBtn').addEventListener('click', async () => {
    if (!ofertaPendiente) return;
    
    llamadaEntrante.style.display = 'none';
    
    peerConnection = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    
    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    
    peerConnection.ontrack = (event) => {
        console.log('✅ Paciente recibió stream');
        remoteVideo.srcObject = event.streams[0];
        
        document.getElementById('remoteLabel').textContent = `Con ${ofertaPendiente.callerName}`;
        document.getElementById('llamadaOverlay').style.display = 'none';
        
        remoteVideo.onloadeddata = () => {
            remoteVideo.play().then(() => {
                console.log('✅ Video paciente reproduciendo');
                llamadaEnCurso = true;
            });
        };
    };
    
    peerConnection.onicecandidate = (e) => {
        if (e.candidate) {
            socket.emit('candidato', { targetId: ofertaPendiente.callerId, candidato: e.candidate });
        }
    };
    
    await peerConnection.setRemoteDescription(ofertaPendiente.oferta);
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    socket.emit('respuesta', { targetId: ofertaPendiente.callerId, respuesta: answer });
    
    colgarBtn.disabled = false;
});

// RESPUESTAS Y CANDIDATOS
socket.on('respuesta', async (data) => {
    if (peerConnection) await peerConnection.setRemoteDescription(data.respuesta);
});

socket.on('candidato', async (data) => {
    if (peerConnection && data.candidato) {
        await peerConnection.addIceCandidate(data.candidato);
    }
});

// ============================================
// COLGAR LLAMADA
// ============================================
colgarBtn.addEventListener('click', () => {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    remoteVideo.srcObject = null;
    document.getElementById('remoteLabel').textContent = 'Esperando...';
    colgarBtn.disabled = true;
    llamadaEnCurso = false;
    
    if (salaId) {
        socket.emit('colgar', { salaId });
    }
});

socket.on('llamada-terminada', () => {
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    remoteVideo.srcObject = null;
    document.getElementById('remoteLabel').textContent = 'Esperando...';
    colgarBtn.disabled = true;
    llamadaEnCurso = false;
});

// ============================================
// BOTONES DE AUDIO Y VIDEO
// ============================================
muteAudioBtn.addEventListener('click', () => {
    if (!localStream) return;
    audioEnabled = !audioEnabled;
    localStream.getAudioTracks().forEach(track => track.enabled = audioEnabled);
    muteAudioBtn.innerHTML = audioEnabled ?
        '<i class="fas fa-microphone"></i>' :
        '<i class="fas fa-microphone-slash"></i>';
});

muteVideoBtn.addEventListener('click', () => {
    if (!localStream) return;
    videoEnabled = !videoEnabled;
    localStream.getVideoTracks().forEach(track => track.enabled = videoEnabled);
    muteVideoBtn.innerHTML = videoEnabled ?
        '<i class="fas fa-video"></i>' :
        '<i class="fas fa-video-slash"></i>';
});

// ============================================
// COMPARTIR PANTALLA - SOLO DOCTOR PUEDE COMPARTIR
// ============================================

compartirBtn.addEventListener('click', async () => {
    // SOLO EL DOCTOR PUEDE COMPARTIR PANTALLA
    if (miRol !== 'doctor') {
        alert('Solo el doctor puede compartir pantalla');
        return;
    }

    if (!llamadaEnCurso) {
        alert('Debes estar en una llamada para compartir pantalla');
        return;
    }

    if (!compartiendo) {
        try {
            // Solicitar pantalla para compartir
            screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true
            });

            console.log('🖥️ Doctor: Compartiendo pantalla');

            // Crear nueva conexión peer para la pantalla
            pcPantalla = new RTCPeerConnection({
                iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
            });

            // Añadir tracks de la pantalla a la conexión
            screenStream.getTracks().forEach(track => {
                pcPantalla.addTrack(track, screenStream);
            });

            // Enviar candidatos ICE al paciente
            pcPantalla.onicecandidate = (event) => {
                if (event.candidate) {
                    socket.emit('candidato-pantalla', {
                        targetId: currentCall?.targetId,
                        candidato: event.candidate
                    });
                }
            };

            // Crear oferta y enviarla al paciente
            const offer = await pcPantalla.createOffer();
            await pcPantalla.setLocalDescription(offer);

            socket.emit('compartir-pantalla', {
                targetId: currentCall?.targetId,
                oferta: pcPantalla.localDescription
            });

            compartiendo = true;
            compartirBtn.innerHTML = '<i class="fas fa-stop"></i> Dejar de compartir';

            // Detectar cuando el usuario deja de compartir
            screenStream.getVideoTracks()[0].onended = () => {
                detenerCompartir();
            };

        } catch (error) {
            console.error('Error al compartir pantalla:', error);
            alert('No se pudo compartir la pantalla');
        }
    } else {
        detenerCompartir();
    }
});

// Función para detener compartir (solo doctor)
function detenerCompartir() {
    if (pcPantalla) {
        pcPantalla.close();
        pcPantalla = null;
    }
    if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
        screenStream = null;
    }
    compartiendo = false;
    compartirBtn.innerHTML = '<i class="fas fa-share-alt"></i> Compartir pantalla';
    
    // Notificar al paciente que dejamos de compartir
    if (currentCall?.targetId) {
        socket.emit('detener-compartir', { targetId: currentCall.targetId });
    }
    
    // Eliminar video de pantalla si existe
    const screenVideo = document.getElementById('screenVideo');
    if (screenVideo) screenVideo.remove();
}

// ============================================
// RECIBIR PANTALLA COMPARTIDA (SOLO PACIENTE RECIBE)
// ============================================
socket.on('compartir-pantalla', async (data) => {
    // El paciente recibe la invitación de pantalla
    console.log('📺 Paciente: Recibiendo pantalla compartida del doctor');
    
    try {
        // Si ya existe una conexión de pantalla, cerrarla
        if (pcPantalla) {
            pcPantalla.close();
            pcPantalla = null;
        }

        // Crear conexión peer para recibir pantalla
        pcPantalla = new RTCPeerConnection({
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        });

        // Cuando llegue el track de pantalla, mostrarlo
        pcPantalla.ontrack = (event) => {
            console.log('✅ Paciente: Track de pantalla recibido');
            
            if (event.streams && event.streams[0]) {
                // Buscar o crear elemento de video para la pantalla
                let screenVideo = document.getElementById('screenVideo');
                if (!screenVideo) {
                    screenVideo = document.createElement('video');
                    screenVideo.id = 'screenVideo';
                    screenVideo.autoplay = true;
                    screenVideo.playsinline = true;
                    screenVideo.className = 'screen-video';
                    
                    // Agregar al wrapper del video remoto
                    const remoteWrapper = document.querySelector('.video-remote-wrapper');
                    if (remoteWrapper) {
                        remoteWrapper.appendChild(screenVideo);
                    }
                }
                
                // Asignar stream y reproducir
                screenVideo.srcObject = event.streams[0];
                screenVideo.onloadeddata = () => {
                    screenVideo.play()
                        .then(() => console.log('✅ Paciente: Video de pantalla reproduciendo'))
                        .catch(e => console.warn('⚠️ Error al reproducir pantalla:', e));
                };
            }
        };

        // Manejar candidatos ICE
        pcPantalla.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit('candidato-pantalla', {
                    targetId: data.callerId,
                    candidato: event.candidate
                });
            }
        };

        // Establecer la oferta del doctor
        await pcPantalla.setRemoteDescription(data.oferta);
        console.log('✅ Paciente: Remote description de pantalla establecida');
        
        // Crear respuesta y enviarla al doctor
        const answer = await pcPantalla.createAnswer();
        await pcPantalla.setLocalDescription(answer);
        
        socket.emit('respuesta-pantalla', {
            targetId: data.callerId,
            respuesta: pcPantalla.localDescription
        });
        
        console.log('✅ Paciente: Respuesta de pantalla enviada');
        
    } catch (error) {
        console.error('❌ Error al recibir pantalla:', error);
    }
});

// Recibir respuesta de pantalla (doctor)
socket.on('respuesta-pantalla', async (data) => {
    console.log('🖥️ Doctor: Recibió respuesta de pantalla');
    if (pcPantalla) {
        try {
            await pcPantalla.setRemoteDescription(data.respuesta);
            console.log('✅ Doctor: Conexión de pantalla establecida');
        } catch (error) {
            console.error('❌ Error al establecer conexión de pantalla:', error);
        }
    }
});

// Intercambio de candidatos ICE (ambos)
socket.on('candidato-pantalla', async (data) => {
    console.log('📡 Recibido candidato de pantalla');
    if (pcPantalla && data.candidato) {
        try {
            await pcPantalla.addIceCandidate(data.candidato);
            console.log('✅ Candidato de pantalla agregado');
        } catch (error) {
            console.error('❌ Error al agregar candidato de pantalla:', error);
        }
    }
});

// Cuando el doctor deja de compartir
socket.on('detener-compartir', () => {
    console.log('🖥️ Doctor dejó de compartir pantalla');
    const screenVideo = document.getElementById('screenVideo');
    if (screenVideo) {
        screenVideo.remove();
    }
    if (pcPantalla) {
        pcPantalla.close();
        pcPantalla = null;
    }
});


// ============================================
// LEVANTAR MANO
// ============================================
manoBtn.addEventListener('click', () => {
    if (salaId) {
        socket.emit('levantar-mano', {
            salaId,
            nombre: miNombre
        });
        
        // Feedback visual
        manoBtn.style.background = '#28a745';
        setTimeout(() => {
            manoBtn.style.background = '#ffc107';
        }, 500);
    }
});

socket.on('mano-levantada', (data) => {
    const notif = document.createElement('div');
    notif.className = 'mano-notificacion';
    notif.innerHTML = `
        <i class="fas fa-hand-paper"></i> ${data.nombre} levantó la mano
    `;
    document.body.appendChild(notif);
    setTimeout(() => notif.remove(), 3000);
});

// ============================================
// CHAT COMPLETO
// ============================================
function crearChatCompleto() {
    const chatContainer = document.getElementById('chatContainer');
    chatContainer.innerHTML = `
        <div class="chat-container">
            <div class="chat-header">
                <i class="fas fa-comment"></i> Chat
            </div>
            <div class="chat-mensajes" id="chatMensajes"></div>
            <div class="chat-input">
                <input type="text" id="chatInput" placeholder="Escribe un mensaje...">
                <button id="enviarChatBtn"><i class="fas fa-paper-plane"></i></button>
            </div>
        </div>
    `;

    document.getElementById('enviarChatBtn').addEventListener('click', enviarMensaje);
    document.getElementById('chatInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') enviarMensaje();
    });
}

function enviarMensaje() {
    const input = document.getElementById('chatInput');
    const mensaje = input.value.trim();
    if (mensaje && salaId) {
        socket.emit('mensaje-chat', {
            salaId,
            de: miNombre,
            mensaje
        });
        input.value = '';
    }
}

socket.on('mensaje-chat', (data) => {
    const chatMensajes = document.getElementById('chatMensajes');
    if (!chatMensajes) return;
    
    const mensajeDiv = document.createElement('div');
    mensajeDiv.className = `mensaje ${data.de === miNombre ? 'propio' : 'otro'}`;
    mensajeDiv.innerHTML = `
        <strong>${data.de}:</strong> ${data.mensaje}
        <span class="hora">${new Date().toLocaleTimeString()}</span>
    `;
    chatMensajes.appendChild(mensajeDiv);
    chatMensajes.scrollTop = chatMensajes.scrollHeight;
});

// Inicializar chat
setTimeout(crearChatCompleto, 1000);

// ============================================
// DESCONEXIÓN DE PACIENTE
// ============================================
socket.on('paciente-desconectado', ({ pacienteId }) => {
    const card = document.getElementById(`paciente-${pacienteId}`);
    if (card) card.remove();
});

socket.on('doctor-desconectado', () => {
    alert('El doctor se ha desconectado');
    window.location.reload();
});

// ============================================
// LIMPIEZA AL SALIR
// ============================================
window.addEventListener('beforeunload', () => {
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    if (screenStream) screenStream.getTracks().forEach(track => track.stop());
    if (peerConnection) peerConnection.close();
    if (pcPantalla) pcPantalla.close();
});