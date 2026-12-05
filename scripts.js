// =====================================================================
//  Helper functions
// =====================================================================

function cell(index) {
    return document.getElementById('c' + (index + 1));
}

function setCell(index, mark) {
    cell(index).textContent = mark;
}

function setLabel(id, text) {
    document.getElementById(id).textContent = text;
}

function addChatLine(text) {
    const chatLog = document.getElementById('chat-log');
    chatLog.value += text + '\n';
    chatLog.scrollTop = chatLog.scrollHeight;
}

// Adds a function to each cell that calls everything in cell click
// handlers.  The handlers will need the index rather than the button,
// so it's passed explicitly rather than using event.target .
const cellClickHandlers = [];
for (let i = 0; i < 9; i++) {
    cell(i).onclick = () => {
        for (const handler of [...cellClickHandlers]) {
            handler(i);
        }
    };
}

// Adds a function to the list of handlers and returns
// a function to call to remove the handler.
function onCellClick(handler) {
    cellClickHandlers.push(handler);
    return () => {
        const pos = cellClickHandlers.indexOf(handler);
        if (pos !== -1) cellClickHandlers.splice(pos, 1);
    };
}

// =====================================================================
//  Connection between tabs (Already works)
//  BroadcastChannel sends a message to every other tab that opened a
//  channel with the same name. It never sends back to yourself.
// =====================================================================
class Connection {
    constructor(room) {
        this.id = Math.random().toString(36).slice(2, 6);   // short random id for this tab
        this.channel = new BroadcastChannel('tictactoe-' + room);
        this.handlers = [];

        // Runs every time ANOTHER tab sends something on this channel.
        this.channel.onmessage = (event) => {
            const msg = event.data;
            console.log('received', msg);
            for (const handler of [...this.handlers]) {
                handler(msg);
            }
        };
    }

    // Send a message object to the other tab(s). Adds "from" = this tab's id.
    // Example: conn.send({ type: 'move', index: 4, n: 0 });
    // postMessage is an asynchronous method of BroadcastChannel
    send(msg) {
        const fullMsg = { ...msg, from: this.id };
        console.log('sent', fullMsg);
        this.channel.postMessage(fullMsg);
    }

    // Call handler(msg) for every incoming message.
    // Returns a function that can be called to stop listening
    // Example:
    //   const stop = conn.onMessage(msg => console.log(msg));
    //   stop();
    onMessage(handler) {
        this.handlers.push(handler);
        // When the returned function is called the handler is removed
        // Note: the handler is remembered through the closure
        return () => {
            this.handlers = this.handlers.filter(h => h !== handler);
        };
    }
}

// =====================================================================
//  Connect button + chat (this already works)
// =====================================================================
let conn = null;

document.getElementById('connect-btn').onclick = () => {
    const room = document.getElementById('room-txt').value || 'room-1';
    conn = new Connection(room);
    setLabel('tab-lbl', 'Connected as tab ' + conn.id);

    document.getElementById('connect-btn').disabled = true;
    document.getElementById('room-txt').disabled = true;
    document.getElementById('host-btn').disabled = false;
    document.getElementById('join-btn').disabled = false;
    document.getElementById('chat-txt').disabled = false;
    document.getElementById('chat-btn').disabled = false;

    // Show chat messages from the other tab
    // Note: This is a regular function, not asynchronous.
    // The asynchronous part comes from the fact that postMessage
    // sends messages asynchronously that are queued to be
    // handled one at a time by the channel's onmessage
    // function.
    conn.onMessage((msg) => {
        if (msg.type === 'chat') {
            addChatLine(msg.from + ': ' + msg.text);
        }
    });
};

document.getElementById('chat-btn').onclick = () => {
    const input = document.getElementById('chat-txt');
    if (input.value === '') return;
    conn.send({ type: 'chat', text: input.value });   // Send to the other tab
    addChatLine('me: ' + input.value);
    input.value = '';
};

document.getElementById('host-btn').onclick = () => {
    document.getElementById('host-btn').disabled = true;
    document.getElementById('join-btn').disabled = true;
    startAsHost();
};

document.getElementById('join-btn').onclick = () => {
    document.getElementById('host-btn').disabled = true;
    document.getElementById('join-btn').disabled = true;
    startAsGuest();
};


// #####################################################################
//  The following functions are for you to fill in according
//  to the instructions in the README. You may add additional functions
//  to call from inside these ones if it makes writing the code easier
//  or reading it more understandable.
//
// It is also allowed to turn any of the async functions into promise
// chaining if desired, however I believe it is more difficult. You'll
// be graded on the presence of required functionality, not individual
// functions.
// #####################################################################

const TURN_TIME_MS = 60 * 1000;   // 60 seconds per move
let opponentId = null;            // the other player's tab id 

// ---------------------------------------------------------------------
// Return 'X', 'O', 'draw' or null (game not over yet) depending on the
// state of the board.
// board should be a 9-element array representing each position
// ('X', 'O' or null).
// ---------------------------------------------------------------------
function checkWinner(board) {
    const winningLines = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
        [0, 4, 8],
        [2, 4, 6]
    ];

    // Check each possible winning line
    for (const [a, b, c] of winningLines) {
        if (board[a] !== null &&
            board[a] === board[b] &&
            board[b] === board[c]) {
            return board[a];
        }
    }

    // Check if the board is full
    if (!board.includes(null)) {
        return 'draw';
    }

    return null;
}

// ---------------------------------------------------------------------
// Wait for a click (as a Promise).
// Resolve with the index of the next click on an empty cell
// (or with null if time runs out, once you add timeoutMs).
// You are given a starter version, but you need to modify it so that
// it keeps waiting for another click if the clicked cell is not empty.
// ---------------------------------------------------------------------
function waitForClick(board, timeoutMs) {
    return new Promise((resolve) => {
        let timer;

        const stop = onCellClick((index) => {
            // Ignore occupied cells
            if (board[index] !== null) return;

            stop();
            clearTimeout(timer);
            resolve(index);
        });

        // Stop waiting when time runs out
        if (timeoutMs !== undefined) {
            timer = setTimeout(() => {
                stop();
                resolve(null);
            }, timeoutMs);
        }
    });
}

// ---------------------------------------------------------------------
// Resolve with the next message whose type is in the `types` array
// (or with null if timeoutMs passes first, once you add it).
// ---------------------------------------------------------------------
function waitForMessage(types, timeoutMs) {
    return new Promise((resolve) => {
        let timer;

        const stop = conn.onMessage((msg) => {
            // Ignore unwanted message types
            if (!types.includes(msg.type)) return;

            stop();
            clearTimeout(timer);
            resolve(msg);
        });

        if (timeoutMs !== undefined) {
            timer = setTimeout(() => {
                stop();
                resolve(null);
            }, timeoutMs);
        }
    });
}

// ---------------------------------------------------------------------
// Host: wait for 'hello', remember who sent it (opponentId),
//       reply 'welcome', then call playGame('X').
// Guest: send 'hello' every second until a 'welcome' addressed to
//        this tab arrives, set opponentId to its sender,
//        then call playGame('O').
// ---------------------------------------------------------------------
async function startAsHost() {
    setLabel('game-over-lbl',
        'Waiting for someone to join...');

    const msg = await waitForMessage(['hello']);

    opponentId = msg.from;

    conn.send({
        type: 'welcome',
        to: opponentId
    });

    playGame('X');
}

async function startAsGuest() {
    setLabel('game-over-lbl',
        'Looking for a host...');

    while (true) {
        conn.send({ type: 'hello' });

        const msg = await waitForMessage(
            ['welcome'], 1000
        );

        if (msg !== null && msg.to === conn.id) {
            opponentId = msg.from;
            break;
        }
    }

    playGame('O');
}


// ---------------------------------------------------------------------
// The game loop. myMark is 'X' (host) or 'O' (guest) 
// ---------------------------------------------------------------------
async function playGame(myMark) {
    const board = Array(9).fill(null);
    let turn = 'X';
    let moveNumber = 0;

    setLabel('me-lbl', myMark);
    setLabel('game-over-lbl', '');

    while (checkWinner(board) === null) {
        setLabel('next-lbl', turn);

        const stopCountdown = startCountdown(TURN_TIME_MS);
        let index;

        if (turn === myMark) {
            // Wait for my move
            index = await waitForClick(board, TURN_TIME_MS);

            stopCountdown();

            if (index === null) {
                conn.send({ type: 'forfeit' });

                setLabel('game-over-lbl',
                    'You ran out of time. You lose.');

                return;
            }

            board[index] = turn;
            setCell(index, turn);

            conn.send({
                type: 'move',
                index: index,
                n: moveNumber
            });

        } else {
            // Wait for the opponent's move
            const msg = await waitForMessage(
                ['move', 'forfeit'],
                TURN_TIME_MS + 1000
            );

            stopCountdown();

            if (msg === null || msg.type === 'forfeit') {
                setLabel('game-over-lbl',
                    'No move from your opponent in time. You win!');

                return;
            }

            index = msg.index;
            board[index] = turn;
            setCell(index, turn);
        }

        // Switch to the next player
        moveNumber++;
        turn = turn === 'X' ? 'O' : 'X';
    }

    const winner = checkWinner(board);

    setLabel('next-lbl', '');

    if (winner === 'draw') {
        setLabel('game-over-lbl', "It's a draw!");
    } else if (winner === myMark) {
        setLabel('game-over-lbl', 'You win!');
    } else {
        setLabel('game-over-lbl', 'You lose.');
    }
}

// ---------------------------------------------------------------------
// Show the seconds left in 'timer-lbl'. Return a function that stops it.
// ---------------------------------------------------------------------
function startCountdown(ms) {
    const endTime = Date.now() + ms;

    const show = () => {
        const secondsLeft = Math.max(
            0,
            Math.ceil((endTime - Date.now()) / 1000)
        );

        setLabel('timer-lbl', secondsLeft);
    };

    show();

    const interval = setInterval(show, 250);

    return () => {
        clearInterval(interval);
        setLabel('timer-lbl', '');
    };
}
