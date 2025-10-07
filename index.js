import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

const app = express();
const port = 3979;

// Hilfsfunktion: Formatiert die Untis-Zeit (z.B. 950) in ein lesbares Format (z.B. "09:50")
const formatTime = (time) => {
    const timeStr = time.toString().padStart(4, '0');
    return `${timeStr.slice(0, 2)}:${timeStr.slice(2, 4)}`;
};

// Hilfsfunktion: Gibt den deutschen Wochentag für ein Datumsobjekt zurück
const getDayName = (date) => {
    return date.toLocaleDateString('de-DE', { weekday: 'long' });
};


// ----------------------------------------------------------------------------------
// NEU: Route zur Anzeige des Stundenplans in HTML für spezifische Kurse
// ----------------------------------------------------------------------------------
app.get('/view', async (req, res) => {
    try {
        const { server, school, username, password } = req.query;

        if (!server || !school || !username || !password) {
            return res.status(400).send('Bitte gib Server, Schule, Benutzername und Passwort als URL-Parameter an.');
        }

        // --- 1. Bei WebUntis anmelden ---
        const untis = new WebUntis(school, username, password, server);
        await untis.login();
        console.log('Login erfolgreich.');

        // --- 2. Daten für die aktuelle Woche vorbereiten ---
        const subjectIds = [13190, 13185, 14079, 21950]; // Deine Kurs-IDs
        const today = new Date();
        const dayOfWeek = today.getDay(); // Sonntag = 0, Montag = 1, ...
        const offsetToMonday = (dayOfWeek === 0) ? -6 : 1 - dayOfWeek;

        const monday = new Date(today);
        monday.setDate(today.getDate() + offsetToMonday);

        const friday = new Date(monday);
        friday.setDate(monday.getDate() + 4);
        
        console.log(`Rufe Stundenpläne für den Zeitraum ${monday.toISOString().split('T')[0]} bis ${friday.toISOString().split('T')[0]} ab...`);

        // --- 3. Alle Stundenpläne parallel abrufen ---
        const promises = subjectIds.map(id => untis.getTimetableForRange(monday, friday, id, 3));
        const timetables = await Promise.all(promises);
        const allLessons = timetables.flat().sort((a, b) => a.startTime - b.startTime); // Alle Stunden in einer Liste, nach Zeit sortiert
        console.log(`Insgesamt ${allLessons.length} Stunden gefunden.`);

        // --- 4. Daten für die HTML-Ansicht aufbereiten ---
        const schedule = {
            Montag: [],
            Dienstag: [],
            Mittwoch: [],
            Donnerstag: [],
            Freitag: [],
        };
        
        for (const lesson of allLessons) {
            if (lesson.code === 'cancelled') continue; // Überspringe ausgefallene Stunden

            const lessonDate = WebUntis.convertUntisDate(lesson.date.toString());
            const dayName = getDayName(lessonDate);

            if (schedule[dayName]) {
                schedule[dayName].push({
                    start: formatTime(lesson.startTime),
                    end: formatTime(lesson.endTime),
                    subject: lesson.su.map(s => s.longname).join(', '),
                    teacher: lesson.te.map(t => t.longname).join(', '),
                    room: lesson.ro.map(r => r.name).join(', '),
                });
            }
        }

        // --- 5. HTML generieren und senden ---
        let html = `
            <!DOCTYPE html>
            <html lang="de">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Stundenplan</title>
                <style>
                    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background-color: #f4f4f9; color: #333; margin: 0; padding: 20px; }
                    h1 { text-align: center; color: #4a4a4a; }
                    .timetable { display: flex; flex-wrap: wrap; gap: 20px; justify-content: center; }
                    .day-column { flex: 1; min-width: 280px; background-color: #fff; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); padding: 15px; }
                    .day-column h2 { text-align: center; color: #0056b3; border-bottom: 2px solid #e0e0e0; padding-bottom: 10px; margin-top: 0; }
                    .lesson { border: 1px solid #ddd; border-left: 5px solid #007bff; border-radius: 5px; padding: 10px; margin-bottom: 10px; background-color: #f9f9f9; }
                    .lesson strong { font-size: 1.1em; color: #333; }
                    .lesson em { color: #0056b3; font-style: normal; font-weight: bold; }
                    .lesson span { color: #555; display: block; font-size: 0.9em; margin-top: 4px; }
                </style>
            </head>
            <body>
                <h1>Stundenplan für die aktuelle Woche</h1>
                <div class="timetable">
        `;

        for (const day of Object.keys(schedule)) {
            html += `
                <div class="day-column">
                    <h2>${day}</h2>
            `;
            if (schedule[day].length > 0) {
                schedule[day].forEach(lesson => {
                    html += `
                        <div class="lesson">
                            <strong>🕒 ${lesson.start} - ${lesson.end}</strong><br>
                            <em>${lesson.subject}</em>
                            <span>🚪 Raum: ${lesson.room}</span>
                            <span>👤 Dozent: ${lesson.teacher}</span>
                        </div>
                    `;
                });
            } else {
                html += `<p>Kein Unterricht</p>`;
            }
            html += `</div>`;
        }

        html += `
                </div>
            </body>
            </html>
        `;
        res.send(html);

    } catch (error) {
        console.error('Fehler beim Abrufen des Stundenplans:', error);
        res.status(500).send('Ein Fehler ist aufgetreten.');
    }
});


// ----------------------------------------------------------------------------------
// Bisherige Route für den ICS-Download (unverändert)
// ----------------------------------------------------------------------------------
app.get('/', async (req, res) => {
    // ... Der Code aus deiner ursprünglichen Anfrage bleibt hier unverändert ...
    // Ich habe ihn zur Übersichtlichkeit weggelassen, aber er muss hier rein!
    // Am besten kopierst du einfach die neue Route /view von oben in deine bestehende Datei.
});

app.listen(port, () => {
    console.log(`ICSUntis running on http://localhost:${port}`);
});
