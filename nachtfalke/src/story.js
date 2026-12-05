export const STORY = {
  intro: [
    'Nordseeküste, 2041. Seit dem Zusammenbruch der Energienetze kaufen Konzerne und Privatarmeen, was Staaten nicht mehr schützen können.',
    'Die Söldnerarmee GRAUWOLF unter Oberst Lucan Varga hat den Hafen von Kessel besetzt und HELIOS erbeutet: einen EMP-Sprengsatz, der halb Europa in die Dunkelheit stürzen kann.',
    'Trupp Sieben sollte HELIOS bergen. Der Helikopter wurde über dem Hafenbecken abgeschossen. Nur einer hat es an Land geschafft. Rufzeichen: Falke.'
  ],
  cast: [
    ['Sgt. Falke', 'Einziger Überlebender von Trupp Sieben. Wortkarg und präzise, gibt nicht auf.'],
    ['Major Imke Berg · „Adler-Eins“', 'Führt den Einsatz aus der Ferne. Ihre Stimme im Funk ist alles, was Falke noch bleibt.'],
    ['Oberst Lucan Varga', 'Ehemaliger Elite-Offizier, heute Kopf von Grauwolf. Trägt einen schweren Kampfpanzer und glaubt, die Welt brauche einen Neustart im Dunkeln.']
  ],
  epilogue: 'Über Kessel gehen die Lichter wieder an. HELIOS ist in sicheren Händen, Oberst Varga in Gewahrsam. Irgendwo über der Nordsee nimmt ein Helikopter einen einzelnen Soldaten an Bord. Rufzeichen: Falke. Einsatz beendet.'
};
export const MISSIONS = [
  {
    title: 'Akt I · Ankunft', where: 'Hafen Kessel, Kai 3 · 18:42 Uhr', teaser: 'Allein an Land. Grauwolf-Patrouillen durchkämmen den Kai.',
    brief: 'Dein Trupp wurde beim Absprung über dem Hafen abgeschossen. Nur du hast es an Land geschafft. Grauwolf-Patrouillen durchkämmen den Kai und suchen nach Überlebenden. Sie nutzen Deckung: flankiere sie.',
    obj: 'Patrouille ausschalten', wave: 'sssssss', max: 4,
    start: [['Adler-Eins', 'Falke, hier Adler-Eins. Du lebst. Vom Rest des Trupps empfange ich nichts mehr.'], ['Falke', 'Verstanden. Wo ist Varga?'], ['Adler-Eins', 'Irgendwo am Hafen, mit HELIOS. Erst mal: Patrouille von Norden. Nutz die Container als Deckung.']],
    mid: [['Adler-Eins', 'Sie rufen Verstärkung. Bleib in Bewegung, Falke.']],
    end: [['Adler-Eins', 'Kai gesichert. Ich höre ihren Funk ab … sie verladen etwas zwischen den Containern.']]
  },
  {
    title: 'Akt II · Stahlschlucht', where: 'Containerlager · 19:05 Uhr', teaser: 'Stoßtrupps mit Schrotflinten wollen dich flankieren.',
    brief: 'Varga schickt seine Stoßtrupps: schnelle Kämpfer mit Schrotflinten, die dich flankieren wollen. Lass sie nicht nah ran. Wenn sie sich hinter Containern sammeln, hilft eine Granate.',
    obj: 'Stoßtrupps zurückschlagen', wave: 'ssassasassass', max: 5,
    start: [['Adler-Eins', 'Bewegung zwischen den Containerreihen. Mehrere Signaturen, sie kommen schnell.'], ['Falke', 'Sollen sie kommen.']],
    mid: [['Varga', 'Du bist also der Vogel, der nicht vom Himmel fallen wollte. Hier spricht Oberst Varga.'], ['Varga', 'Mut ist eine schöne Sache, Falke. Im Dunkeln nützt er dir nichts.']],
    end: [['Adler-Eins', 'Er hat den alten Funkmast aktiviert. Darüber will er HELIOS zünden, heute Nacht noch.'], ['Falke', 'Dann schalte ich ihn ab.']]
  },
  {
    title: 'Akt III · Der Sender', where: 'Funkmast Nord · 19:31 Uhr', teaser: 'Halte den Funkmast, bis der Störsender durch ist.',
    brief: 'Adler-Eins stört das Zündsignal aus der Ferne, aber nur, solange Grauwolf den Mast nicht zurückerobert. Jeder Feind, den du ausschaltest, bringt den Störsender weiter.',
    obj: 'Störsender schützen', wave: 'ssasassasassassas', max: 6,
    start: [['Adler-Eins', 'Störsender läuft. Jeder Grauwolf, den du ausschaltest, verschafft mir Zeit.'], ['Adler-Eins', 'Sie kommen aus allen Richtungen, Falke.']],
    mid: [['Varga', 'Du kämpfst für eine Welt, die dich längst vergessen hat.'], ['Falke', 'Dann erinnert sie sich eben morgen.']],
    end: [['Adler-Eins', 'Signal gestört! HELIOS kann nicht mehr ferngezündet werden.'], ['Adler-Eins', 'Aber Varga kommt selbst. Schwere Rüstung … ziel auf den Visor.']]
  },
  {
    title: 'Finale · Oberst Varga', where: 'Kai 3 · 19:58 Uhr', teaser: 'Varga im Kampfpanzer. Der Visor ist seine Schwachstelle.',
    brief: 'Varga will HELIOS von Hand zünden. Er trägt einen Kampfpanzer mit Rotationsgeschütz und hat seine letzte Garde dabei. Sein leuchtender Visor ist die einzige Schwachstelle.',
    obj: 'Oberst Varga stoppen', wave: 'sashsassas', max: 6, boss: true,
    start: [['Varga', 'Schluss mit dem Versteckspiel, Falke. Komm raus.'], ['Adler-Eins', 'Das ist er. Viel Glück.']],
    mid: [['Varga', 'Unmöglich … wer bist du?'], ['Falke', 'Nur ein Vogel, der nicht fallen wollte.']],
    end: [['Adler-Eins', 'Varga ist am Boden. HELIOS ist gesichert.'], ['Adler-Eins', 'Ein Helikopter ist unterwegs. Diesmal holen wir dich ab, Falke.']]
  }
];
