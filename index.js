const express = require('express')
const http = require('http')
const { Server } = require('socket.io')

const app = express()
const server = http.createServer(app)

// Настраиваем CORS, чтобы React-клиент мог без проблем подключаться
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST'],
    },
})

// Наша "База данных" в оперативной памяти
let users = [
    { id: 1, name: 'Супер Дмитрий', isOnline: false },
    { id: 2, name: 'Александр', isOnline: false },
    { id: 3, name: 'Анатолий', isOnline: false },
    { id: 4, name: 'Надежда', isOnline: false },
    { id: 5, name: 'Свободный слот', isOnline: false },
    { id: 6, name: 'Свободный слот', isOnline: false },
    { id: 7, name: 'Свободный слот', isOnline: false },
    { id: 8, name: 'Свободный слот', isOnline: false },
]

// Вспомогательный объект для связи реального socket.id с id нашего пользователя
const socketToUserMap = {}

// Функция для поиска socketId по userId
const getSocketIdByUserId = (userId) => {
    return Object.keys(socketToUserMap).find(
        (key) => socketToUserMap[key] === userId
    )
}

io.on('connection', (socket) => {
    console.log('Новое подключение:', socket.id)
    io.emit('update-user-list', users)

    // --- 1. Логика авторизации и присутствия ---

    // Пользователь выбирает слот на фронтенде
    socket.on('user-login', (userId) => {
        const user = users.find((u) => u.id === userId)

        if (user) {
            user.isOnline = true // Сервер находит пользователя и меняет статус
            socketToUserMap[socket.id] = userId // Запоминаем принадлежность сокета

            // Отправляем самые свежие данные вообще всем подключенным клиентам
            io.emit('update-user-list', users)
        }
    })

    // Ручной запрос списка контактов (при нажатии кнопки "Обновить" на клиенте)
    socket.on('request-user-list', () => {
        io.emit('update-user-list', users)
    })

    // --- 2. Логика WebRTC сигналинга (Управление звонками) ---

    // Создать звонок: Пользователь А звонит Пользователю Б
    socket.on('make-call', ({ targetUserId, offer }) => {
        const targetSocketId = getSocketIdByUserId(targetUserId)
        const callerId = socketToUserMap[socket.id]
        const caller = users.find((u) => u.id === callerId)

        if (targetSocketId) {
            // Сервер ищет сокет Б и пересылает событие входящего вызова с данными звонящего
            io.to(targetSocketId).emit('incoming-call', { from: caller, offer })
        }
    })

    // Принять звонок: Пользователь Б нажал зеленую кнопку
    socket.on('accept-call', ({ targetUserId, answer }) => {
        const targetSocketId = getSocketIdByUserId(targetUserId)
        if (targetSocketId) {
            // Сервер ловит ответный сигнал и перенаправляет обратно пользователю А
            io.to(targetSocketId).emit('call-accepted', { answer })
        }
    })

    // Передача ICE-кандидатов (постепенный обмен сетевыми маршрутами для чистого WebRTC)
    socket.on('ice-candidate', ({ targetUserId, candidate }) => {
        const targetSocketId = getSocketIdByUserId(targetUserId)
        if (targetSocketId) {
            io.to(targetSocketId).emit('ice-candidate', { candidate })
        }
    })

    // Отклонить звонок: Пользователь Б нажал красную кнопку
    socket.on('reject-call', ({ targetUserId }) => {
        const targetSocketId = getSocketIdByUserId(targetUserId)
        if (targetSocketId) {
            io.to(targetSocketId).emit('call-rejected')
        }
    })

    // Закончить звонок: Любой из двоих положил трубку в процессе разговора
    socket.on('end-call', ({ targetUserId }) => {
        const targetSocketId = getSocketIdByUserId(targetUserId)
        if (targetSocketId) {
            io.to(targetSocketId).emit('call-ended')
        }
    })

    // --- 3. Обработка отключения ---

    socket.on('disconnect', () => {
        const userId = socketToUserMap[socket.id]
        if (userId) {
            const user = users.find((u) => u.id === userId)
            if (user) {
                user.isOnline = false
            }
            delete socketToUserMap[socket.id]

            // Мгновенно обновляем список у остальных, если кто-то "отвалился"
            io.emit('update-user-list', users)
        }
        console.log('Пользователь отключился:', socket.id)
    })
})

const PORT = process.env.PORT || 5000
server.listen(PORT, () => {
    console.log(`Сигнальный сервер myMessengerNew запущен на порту ${PORT}`)
})
