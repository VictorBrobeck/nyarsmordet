// UI-texter på svenska och engelska (stilguiden avsnitt 7). Spelinnehåll renderas av motorn ur världsfilen.
import type { Lang } from '../engine/world';

export interface Strings {
  title: string;
  tagline: string;
  langLabel: string;
  nowLabel: string;
  nowJoin: string;
  codeLabel: string;
  codePlaceholder: string;
  nameLabel: string;
  namePlaceholder: string;
  join: string;
  host: string;
  codeError: string;
  nameError: string;
  comingSoon: string;
  stickerRow: string;
}

export const STRINGS: Record<Lang, Strings> = {
  sv: {
    title: 'Nyårsmordet',
    tagline: 'Någon har mördats på nyårsfesten. Alla är misstänkta.',
    langLabel: 'Språk',
    nowLabel: 'Nu',
    nowJoin: 'Skriv spelkoden och ditt namn, tryck sedan Gå med.',
    codeLabel: 'Spelkod',
    codePlaceholder: 'T.ex. KRAN',
    nameLabel: 'Ditt namn',
    namePlaceholder: 'Som de andra känner dig',
    join: 'Gå med',
    host: 'Skapa ett spel',
    codeError: 'Koden stämmer inte. Kolla tecknen och försök igen.',
    nameError: 'Skriv ett namn så att de andra vet vem du är.',
    comingSoon: 'Vänta på värden. Mördaren har inte bråttom. (Anslutningen kommer i nästa version.)',
    stickerRow: 'Kvällens kännetecken',
  },
  en: {
    title: 'The New Year Murder',
    tagline: 'Someone has been murdered at the New Year party. Everyone is a suspect.',
    langLabel: 'Language',
    nowLabel: 'Now',
    nowJoin: 'Enter the game code and your name, then tap Join.',
    codeLabel: 'Game code',
    codePlaceholder: 'E.g. KRAN',
    nameLabel: 'Your name',
    namePlaceholder: 'As the others know you',
    join: 'Join',
    host: 'Create a game',
    codeError: 'The code does not match. Check the letters and try again.',
    nameError: 'Write a name so the others know who you are.',
    comingSoon: 'Wait for the host. The murderer is in no hurry. (Joining arrives in the next version.)',
    stickerRow: "Tonight's tell-tale props",
  },
};
