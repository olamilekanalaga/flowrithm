"use client";

import { useSyncExternalStore } from "react";
import { readGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";

const keyPrefix = "flowgrithm-guided-projects:";
const projectId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const subscribers = new Set<() => void>();
const temporaryProjects = new Map<string, string>();

export type GuidedProject = {
  id: string;
  name: string;
  location: string;
  createdAt: string;
  status: "active" | "archived";
};

function readProjects(key: string) {
  const temporary = temporaryProjects.get(key);
  if (temporary !== undefined) return temporary;
  try {
    return window.localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function parseProjects(stored: string): GuidedProject[] {
  try {
    const value = JSON.parse(stored);
    return Array.isArray(value) ? value.filter((project): project is GuidedProject =>
      typeof project?.id === "string" && projectId.test(project.id) && typeof project.name === "string"
      && typeof project.location === "string" && typeof project.createdAt === "string"
      && (project.status === "active" || project.status === "archived")) : [];
  } catch {
    return [];
  }
}

function subscribe(callback: () => void) {
  subscribers.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(keyPrefix)) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function useGuidedProjects() {
  const { ready, registration } = useGuidedRegistration();
  const stored = useSyncExternalStore(
    subscribe,
    () => registration && !registration.signedOut ? readProjects(keyPrefix + registration.id) : "[]",
    () => "[]",
  );
  return { ready, projects: parseProjects(stored) };
}

export function createGuidedProject({ name, location }: Pick<GuidedProject, "name" | "location">): GuidedProject {
  const registration = readGuidedRegistration();
  if (!registration || registration.signedOut) throw new Error("Company sign-in required.");
  const key = keyPrefix + registration.id;
  const project: GuidedProject = {
    id: window.crypto.randomUUID(),
    name,
    location,
    createdAt: new Date().toISOString(),
    status: "active",
  };
  const value = JSON.stringify([project, ...parseProjects(readProjects(key))]);
  try {
    window.localStorage.setItem(key, value);
    temporaryProjects.delete(key);
  } catch {
    temporaryProjects.set(key, value);
  }
  subscribers.forEach(callback => callback());
  return project;
}
