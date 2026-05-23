const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: { origin: "*" }
});

app.use(express.static(path.join(__dirname)));

// Almacenar salas activas
const salas = {};

io.on('connection', (socket) => {
    console.log('🔵 Conectado:', socket.id);

    // Doctor registra y crea sala
    socket.on('doctor-registrar', ({ nombre }) => {
        const salaId = uuidv4().substring(0, 6);
        
        salas[salaId] = {
            doctor: { id: socket.id, nombre },
            pacientes: {}
        };
        
        socket.join(salaId);
        socket.emit('consulta-creada', { 
            salaId, 
            mensaje: 'Sala creada, esperando pacientes' 
        });
        
        console.log(`👨‍⚕️ Doctor ${nombre} creó sala ${salaId}`);
    });

    // Paciente se une (sin link, usamos el ID de sala que envía el cliente)
    socket.on('paciente-unirse', ({ nombre, salaId }) => {
        const sala = salas[salaId];
        
        if (!sala) {
            socket.emit('error', 'Sala no encontrada');
            return;
        }
        
        sala.pacientes[socket.id] = { id: socket.id, nombre };
        socket.join(salaId);
        
        // Notificar al doctor
        io.to(salaId).emit('paciente-conectado', {
            paciente: { id: socket.id, nombre }
        });
        
        // Notificar al paciente
        socket.emit('unido-a-consulta', {
            doctor: sala.doctor,
            salaId
        });
        
        console.log(`👤 Paciente ${nombre} se unió a sala ${salaId}`);
    });

    // WEBRTC SIGNALING
    socket.on('oferta', (data) => {
        console.log(`📞 Oferta de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('oferta', {
            oferta: data.oferta,
            callerName: data.callerName,
            callerId: socket.id
        });
    });

    socket.on('respuesta', (data) => {
        console.log(`📞 Respuesta de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('respuesta', {
            respuesta: data.respuesta
        });
    });

    socket.on('candidato', (data) => {
        console.log(`📡 Candidato de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('candidato', {
            candidato: data.candidato
        });
    });

    // Compartir pantalla - VERSIÓN CORREGIDA
    socket.on('compartir-pantalla', (data) => {
        console.log(`🖥️ Reenviando pantalla de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('compartir-pantalla', {
            oferta: data.oferta,
            callerId: socket.id  // ← ESTO FALTABA
        });
    });

    socket.on('respuesta-pantalla', (data) => {
        console.log(`📞 Respuesta pantalla de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('respuesta-pantalla', {
            respuesta: data.respuesta,
            callerId: socket.id
        });
    });

    socket.on('candidato-pantalla', (data) => {
        console.log(`📡 Candidato pantalla de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('candidato-pantalla', {
            candidato: data.candidato,
            callerId: socket.id
        });
    });

    socket.on('detener-compartir', (data) => {
        console.log(`⏹️ Detener compartir de ${socket.id} para ${data.targetId}`);
        socket.to(data.targetId).emit('detener-compartir');
    });

    // Chat
    socket.on('mensaje-chat', (data) => {
        io.to(data.salaId).emit('mensaje-chat', {
            de: data.de,
            mensaje: data.mensaje,
            hora: new Date().toLocaleTimeString()
        });
    });

    // Levantar mano
    socket.on('levantar-mano', (data) => {
        io.to(data.salaId).emit('mano-levantada', {
            nombre: data.nombre
        });
    });

    // Colgar
    socket.on('colgar', (data) => {
        io.to(data.salaId).emit('llamada-terminada');
    });

    // Desconexión
    socket.on('disconnect', () => {
        console.log('🔴 Desconectado:', socket.id);
        
        for (const salaId in salas) {
            if (salas[salaId].doctor?.id === socket.id) {
                io.to(salaId).emit('doctor-desconectado');
                delete salas[salaId];
                console.log(`🔴 Sala ${salaId} cerrada`);
                break;
            }
            
            if (salas[salaId]?.pacientes[socket.id]) {
                delete salas[salaId].pacientes[socket.id];
                io.to(salaId).emit('paciente-desconectado', {
                    pacienteId: socket.id
                });
                console.log(`👋 Paciente ${salas[salaId].pacientes[socket.id]?.nombre} salió`);
                break;
            }
        }
    });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 Servidor corriendo en http://localhost:${PORT}`);
});