// heart.cpp: a heart rate strap or watch, over Bluetooth. Shared with Hoopoe.
#pragma once
#include "esp_timer.h"
#include "heart.hpp"
#ifndef HALCYON_NAME
#define HALCYON_NAME "Halcyon Aetos"
#endif
inline double seconds() { return esp_timer_get_time() / 1e6; }
bool startHeart(); void stopHeart(); void searchHeart(bool on); void useHeart(const aetos::HeartDevice& d); aetos::HeartNow heartNow();
