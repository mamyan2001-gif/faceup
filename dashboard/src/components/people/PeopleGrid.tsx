"use client";

import { EmptyState } from "@/components/shared/EmptyState";
import { AddMemberDialog } from "@/components/people/AddMemberDialog";
import { PersonCard } from "@/components/people/PersonCard";
import { PersonDetail } from "@/components/people/PersonDetail";
import { Button } from "@/components/ui/button";
import { useFaceFlow } from "@/lib/store";
import { UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";

export function PeopleGrid() {
  const people = useFaceFlow((state) => state.people);
  const photos = useFaceFlow((state) => state.photos);
  const selected = useFaceFlow((state) => state.selectedPersonId);
  const selectPerson = useFaceFlow((state) => state.selectPerson);
  const nameAll = useFaceFlow((state) => state.nameAll);
  const [adding, setAdding] = useState(false);
  const unnamed = people.filter((person) => !person.name.trim());
  const named = people.filter((person) => person.name.trim());

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      const order = [...unnamed, ...named];
      if (order.length === 0) return;
      const current = Math.max(0, order.findIndex((person) => person.id === selected));
      const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const next = order[(current + delta + order.length) % order.length];
      selectPerson(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [named, selectPerson, selected, unnamed]);

  if (people.length === 0) {
    return (
      <>
        <EmptyState
          icon={Users}
          title="No people yet"
          body="Add a member to keep them in the face database."
          action="Add member"
          onAction={() => setAdding(true)}
        />
        <AddMemberDialog open={adding} onOpenChange={setAdding} />
      </>
    );
  }

  return (
    <div className="space-y-8">
      {unnamed.length > 0 ? (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Unnamed</h2>
            <Button variant="quiet" onClick={nameAll}>
              Name all
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {unnamed.map((person, index) => (
              <PersonCard
                key={person.id}
                person={person}
                photos={photos}
                index={index}
                selected={selected === person.id}
                onClick={() => selectPerson(person.id)}
              />
            ))}
          </div>
        </section>
      ) : null}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">People</h2>
          <Button className="bg-[#2f8fd4] text-white" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" /> Add member
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {named.map((person, index) => (
            <PersonCard
              key={person.id}
              person={person}
              photos={photos}
              index={index}
              selected={selected === person.id}
              onClick={() => selectPerson(person.id)}
            />
          ))}
        </div>
      </section>
      <PersonDetail />
      <AddMemberDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
