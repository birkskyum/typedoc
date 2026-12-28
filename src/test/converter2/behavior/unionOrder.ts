export interface Members<T> {
    property: "vue" | "svelte" | "react";
    optional?: "vue" | "svelte" | "react";
    nested: Promise<Map<string, ("vue" | "svelte" | "react")[]>>;
    tuple: ["vue" | "react", ...("vue" | "react")[]];
    alias: Framework | "angular";
    generic: T | "vue" | "react";
    mapped: Promise<Partial<T>>;
}

export type Framework = "vue" | "react";

/** @inline */
export type Inlined = "vue" | "react";

export interface Indexed {
    [key: string]: "vue" | "react";
}

export interface Child extends Members<{ a: 1 }> {}

export function fn<T extends "vue" | "react" = "vue" | "react">(
    param: "vue" | "react",
    inlined: Inlined,
    generic: T,
): "vue" | "react" {
    return param;
}

export function guard(x: unknown): x is "vue" | "react" {
    return !!x;
}
