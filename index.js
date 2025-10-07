import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

const app = express();
const port = 3979;
const PERSON_TYPE_SUBJECT = 3; 

// Hilfsfunktion zur Formatierung des Datums als YYYYMMDD String
// (Wieder nötig, da das Datum jetzt als String-Property im entity-Objekt erwartet wird)
const formatDateToUntis = (date) => {
    const year = date.getFullYear();
    // Monate sind 0-basiert, daher +1. Mit .padStart(2, '0') wird 1 zu "01".
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return parseInt(`${year}${month}${day}`); // WebUntis erwartet oft eine Zahl
};

app.get('/', async (req, res) => {
    try {
        const { server, school, username, password, subjectId } = req.query;

        if (!server || !school || !username || !password || !subjectId) {
            return res.status(400).send('Missing connection data (server, school, username, password) or missing subjectId.');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login();

        // 1. Datumserstellung (als Date-Objekte für die Berechnung)
        const startDateObj = new Date();
        startDateObj.setMonth(startDateObj.getMonth() - 2);
        const endDateObj = new Date();
        endDateObj.setMonth(endDateObj.getMonth() + 2);

        // 2. Formatierung der Daten in das YYYYMMDD-Zahlenformat für WebUntis
        const startDateUntis = formatDateToUntis(startDateObj);
        const endDateUntis = formatDateToUntis(endDateObj);

        // **********************************************
        // KORREKTUR: Datums-Parameter in das entity-Objekt verschieben
        // **********************************************
        
        const entity = {
            id: parseInt(subjectId),
            type: PERSON_TYPE_SUBJECT,
            // Hinzufügen der Datums-Strings/Zahlen direkt in das Entity-Objekt
            startDate: startDateUntis,
            endDate: endDateUntis
        };

        // Die getTimetableFor-Methode wird jetzt nur mit dem entity-Objekt aufgerufen
        const timetable = await untis.getTimetableFor(entity); // Nur ein Argument!
        
        // Der Rest des Codes für die ICS-Erstellung bleibt unverändert.
        const events = timetable
            .filter(lesson => lesson.code !== 'cancelled')
            .map(lesson => {
                const dateStr = lesson.date.toString();
                const year = parseInt(dateStr.slice(0, 4));
                const month = parseInt(dateStr.slice(4, 6));
                const day = parseInt(dateStr.slice(6, 8));

                const startHour = Math.floor(lesson.startTime / 100);
                const startMinute = lesson.startTime % 100;
                const endHour = Math.floor(lesson.endTime / 100);
                const endMinute = lesson.endTime % 100;

                const subjects = lesson.su.map(subject => subject.longname).join(', ');
                const rooms = lesson.ro ? lesson.ro.map(room => room.name).join(', ') : 'No room specified';
                const teachers = lesson.te ? lesson.te.map(teacher => teacher.longname).join(', ') : 'No teacher specified';

                const inf = lesson.info ? `\n\nInfo: ${lesson.info || ''}` : '';
                const fullinfo = `Teacher: ${teachers}${inf}`;

                return {
                    start: [year, month, day, startHour, startMinute],
                    end: [year, month, day, endHour, endMinute],
                    title: subjects || 'Stunde',
                    location: rooms,
                    description: fullinfo,
                };
            });

        const mergedEvents = [];
        for (let i = 0; i < events.length; i++) {
            const currentEvent = events[i];
            const nextEvent = events[i + 1];

            if (
                nextEvent &&
                currentEvent.title === nextEvent.title &&
                currentEvent.location === nextEvent.location &&
                currentEvent.description === nextEvent.description &&
                currentEvent.start[0] === nextEvent.start[0] && // Same year
                currentEvent.start[1] === nextEvent.start[1] && // Same month
                currentEvent.start[2] === nextEvent.start[2] // Same day
            ) {
                mergedEvents.push({
                    ...currentEvent,
                    end: nextEvent.end
                });
                i++; // Skip the next event
            } else {
                mergedEvents.push(currentEvent);
            }
        }

        createEvents(mergedEvents, (error, value) => {
            if (error) {
                console.error(error);
                res.status(500).send('Error during calendar creation.');
                return;
            }

            res.setHeader('Content-Disposition', `attachment; filename="timetable_subject_${subjectId}.ics"`);
            res.setHeader('Content-Type', 'text/calendar');
            res.send(value);
        });
    } catch (error) {
        console.error('Error when retrieving the timetable:', error);
        res.status(500).send('Error when retrieving the timetable.');
    }
});

app.listen(port, () => {
    console.log(`ICSUntis running on http://localhost:${port}`);
});
