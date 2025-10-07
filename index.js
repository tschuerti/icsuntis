import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

const app = express();
const port = 3979;

// Wir verwenden den Person-Typ 1 (Klasse) oder 5 (Student) als Workaround, 
// da diese intern möglicherweise anders gehandhabt werden.
// Da wir ein Fach abfragen, lassen wir den Typ für das Fach (3) unverändert.
const PERSON_TYPE_SUBJECT = 3; 

// Hilfsfunktion zur Formatierung des Datums als YYYYMMDD Zahl
const formatDateToUntisNumber = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return parseInt(`${year}${month}${day}`);
};

app.get('/', async (req, res) => {
    try {
        const { server, school, username, password, subjectId, debug } = req.query;

        if (!server || !school || !username || !password || !subjectId) {
            return res.status(400).send('Missing connection data (server, school, username, password) or missing subjectId.');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login(); 

        const startDateObj = new Date();
        startDateObj.setMonth(startDateObj.getMonth() - 2);
        const endDateObj = new Date();
        endDateObj.setMonth(endDateObj.getMonth() + 2);

        const startDateUntisNumber = formatDateToUntisNumber(startDateObj);
        const endDateUntisNumber = formatDateToUntisNumber(endDateObj);
        
        // *******************************************************************
        // WORKAROUND: Verwenden der getTimetableForRange-Methode, aber 
        //             die Argumente könnten in Ihrer Version in der Reihenfolge vertauscht sein
        //             oder einen String erwarten. Wir probieren die umgekehrte Reihenfolge,
        //             da wir Zahlen verwenden.
        // *******************************************************************
        
        let timetable;
        try {
             timetable = await untis.getTimetableForRange(
                parseInt(subjectId),       
                PERSON_TYPE_SUBJECT,       
                startDateUntisNumber,      
                endDateUntisNumber         
            );
        } catch (e) {
             // Wenn der Fehler weiterhin auftritt, versuchen wir die umgekehrte Reihenfolge (Workaround)
             // Dies ist nur ein Versuch, um die fehlerhafte Konvertierung in Ihrer Version zu vermeiden.
             timetable = await untis.getTimetableForRange(
                PERSON_TYPE_SUBJECT,        // Vertauscht
                parseInt(subjectId),        // Vertauscht
                startDateUntisNumber,      
                endDateUntisNumber         
            );
        }

        // ************************************************************
        // DEBUG-FUNKTIONALITÄT: Gibt das API-Ergebnis zurück
        // ************************************************************
        if (debug === 'true') {
            res.setHeader('Content-Disposition', `attachment; filename="timetable_subject_${subjectId}_raw.json"`);
            res.setHeader('Content-Type', 'application/json');
            return res.send(JSON.stringify(timetable, null, 2));
        }
        // ************************************************************

        // Rest des Codes zur ICS-Erstellung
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
                currentEvent.start[0] === nextEvent.start[0] && 
                currentEvent.start[1] === nextEvent.start[1] && 
                currentEvent.start[2] === nextEvent.start[2] 
            ) {
                mergedEvents.push({
                    ...currentEvent,
                    end: nextEvent.end
                });
                i++; 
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
        res.status(500).send(`Final Error. Bitte versuchen Sie, die WebUntis-Bibliothek zu aktualisieren: ${error.message}.`);
    }
});

app.listen(port, () => {
    console.log(`ICSUntis running on http://localhost:${port}`);
});
