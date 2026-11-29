import type { FamilyContact, GameEdits } from "../store";
import type { PhotoQuizCard } from "../game/PhotoQuiz";
import type { GameTranslator } from "../game/translator";
import { familyMemoryCard } from "../game/faces";
import { landmarkQuizDeck } from "../game/landmarks";
import { happyPlacesQuizDeck } from "../game/happyPlaces";

export type TalkMemory = Pick<PhotoQuizCard, "answer" | "photo" | "photoId"> & {
  memory: string;
};

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function memoryTopic(line: string) {
  return normalize(line)
    .match(/\b(?:tell me about|show me|talk about) (.+)$/)?.[1]
    .replace(/^(?:the|a|an|my) /, "")
    .replace(/ please$/, "");
}

export function talkMemories(
  t: GameTranslator,
  contacts: readonly FamilyContact[],
  edits: GameEdits,
) {
  const places = landmarkQuizDeck(t, edits.places).cards;
  const happy = happyPlacesQuizDeck(t, edits.happyPlaces).cards;
  const people = contacts.map((person) => ({
    ...familyMemoryCard(t, person),
    id: person.id,
  }));
  function match(topic: string) {
    const card =
      topic === "happy place"
        ? (happy.find((place) => {
            const edit = edits.happyPlaces[place.id];
            return edit?.photoId || edit?.memoryLine;
          }) ?? happy[0])
        : [...people, ...places, ...happy].find(
            (entry) => normalize(entry.answer) === topic || entry.id === topic,
          );
    return card?.memory && card.photo
      ? { ...card, memory: card.memory }
      : undefined;
  }
  return { match, offer: match("bakery") };
}
