import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "./container";

export function Hero() {
  return (
    <section
      id="inicio"
      className="relative isolate flex min-h-[calc(100svh-8rem)] w-full items-center overflow-hidden bg-[#071327] px-6 py-12 md:min-h-[calc(100svh-5rem)]"
    >
      <Image
        src="/images/imagen_pc_celular.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="origin-right scale-[0.94] object-cover object-[72%_center] brightness-[0.72] md:scale-[0.9] md:object-[68%_center] lg:object-right"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#071327] via-[#071327]/85 to-[#071327]/20"
      />

      <Container className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="max-w-3xl">
          <h1 className="text-4xl font-extrabold leading-tight text-white sm:text-5xl md:text-6xl lg:text-7xl">
            Gestiona, vende y factura sin complicaciones.
          </h1>

          <p className="mt-6 max-w-[620px] text-base text-white/85 md:text-lg">
            El ERP y POS en la nube para negocios locales. Fácil, rápido y seguro.
          </p>

          <div className="mt-8">
            <Button
              asChild
              size="xl"
              className="rounded-[1.15rem] bg-[#1d7ef2] px-6 py-5 text-lg font-bold text-white shadow-lg shadow-blue-500/30 transition hover:bg-[#0f6fe6]"
            >
              <Link href="/registro" className="inline-flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-lg">
                  <Plus className="h-4 w-4" />
                </span>
                <span>Prueba gratis por 30 días</span>
                <ArrowRight className="h-5 w-5" />
              </Link>
            </Button>

            <p className="mt-3 text-sm text-white/80">Sin tarjeta de crédito</p>
          </div>
        </div>
      </Container>
    </section>
  );
}
